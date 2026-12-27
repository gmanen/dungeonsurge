"""Clothes and armour, each a whole outfit from the neck down: plain clothes,
then cloth, leather and plate, common and rare. Red is the character's main
colour, green its trim, blue its skin."""

import math

import numpy as np

from body import (
    ANKLE, ELBOW, KNEE, PALM, SHOULDER, WRIST, angles, arm, arm_radius, arm_z, boot, boot_point, hand, leg, leg_point,
    leg_x, on_leg, on_torso, ring, shell, sleeve, torso, trouser, trunk,
)
from drawn import pen, tone
from mesh import LEATHERS, METALS, TAU, Atlas, Part, curve, smooth, spline, turn, unit

MAIN, TRIM, SKIN = 0, 1, 2
LINEN = "#cfc1a6"
DARK = "#3b3336"
LEATHER = "#7a5135"
LEATHER_DARK = "#4a3026"
LEATHER_PALE = "#a87b4f"
WOOL, BOOT, BOOT_CUFF, SOLE = (3, 186), (4, 178), (4, 196), "#2a1d18"  # trousers and boots are dyed for each person
IRON = "#66727f"
STEEL = "#7b8792"
GOLD = "#e3b552"
STONE = "#35a89a"  # gems and phials: the one accent colour
METALS.update((IRON, STEEL, GOLD, "#525c68", "#4a535e", "#8d99a3"))
LEATHERS.update((LEATHER, LEATHER_DARK, LEATHER_PALE, "#553625", "#74492e", "#93613a", "#412a20"))
D = math.pi / 180


class Suit:
    def __init__(self, name):
        self.name = name
        self.part = Part(Atlas(1536, 1280))
        self.bones, self.springs = {}, []
        self.swatches = {}

    def patch(self, w, h, colour):
        return self.part.atlas.patch(w, h).fill(colour)

    def plain(self, colour, kind="cloth"):
        """A small piece of one stuff, for small things."""
        key = (str(colour), kind)
        if key not in self.swatches:
            p = self.patch(96, 96, colour)
            if kind == "metal":
                metal(p)
            elif kind == "gem":
                p.shade(lambda u, v: 0.55 + 0.6 * smooth(0.7, 0.1, v) + 0.5 * np.exp(-(((u - 0.55) / 0.08) ** 2) - ((v - 0.35) / 0.1) ** 2))
            else:
                p.shade(lambda u, v: 1.06 - 0.22 * v)
            self.swatches[key] = p
        return self.swatches[key]

    def follower(self, share):
        """A bone at the left shoulder that goes `share` hundredths of the way with the arm (scene/models/character.ts);
        the right one has its twin. For plates that have to stay on top of the shoulder when the arm goes up."""
        for side, m in (("left", 1), ("right", -1)):
            self.bones[f"{side}Follow{share}"] = (side + "Shoulder", (SHOULDER[0] * m, *SHOULDER[1:]))
        return f"leftFollow{share}"

    def cloth_over(self, share, fold=None):
        """Like `follower`, for cloth that lies over a hanging arm: made as it lies there, and moved `share` hundredths
        of the way that the arm leaves its side."""
        for side, m in (("left", 1), ("right", -1)):
            self.bones[f"{side}OverFollow{share}"] = (side + "Shoulder", (SHOULDER[0] * m, *SHOULDER[1:]))
            if fold:  # below this height it hangs down from a raised arm
                self.bones[f"{side}OverDrop{share}"] = (side + "Shoulder", (SHOULDER[0] * m, fold, SHOULDER[2]))
        return f"leftOverFollow{share}"

    def hinges(self, top, half, front, rear, share):
        """Weights for a stiff skirt that hangs from a belt at the height `top`: it turns there, before and behind each
        thigh, `share` hundredths of the way with it. Hung on the thighs themselves it swells, for the hips are lower."""
        for side, m in (("left", 1), ("right", -1)):
            self.bones[f"{side}FrontFollow{share}"] = ("hips", (half * m, top, front))
            self.bones[f"{side}BackFollow{share}"] = ("hips", (half * m, top, rear))

        def near(v):
            left, ahead = smooth(-0.085, 0.085, v[:, 0]), smooth(-0.09, 0.07, v[:, 2])
            return {f"{a}{b}Follow{share}": i * j for a, i in (("left", left), ("right", 1 - left)) for b, j in (("Front", ahead), ("Back", 1 - ahead))}

        return near

    def drops(self, top, half, front, rear, hem, share, soft=0.05, shins=(0, 0), sides=None, belt=None):
        """`hinges` for long cloth, with a second joint where it folds over a knee or on the floor when somebody sits or
        kneels (scene/models/lap.ts). `front` and `rear`: its height and depth in each half, `hem`: how low the cloth
        ends. `shins`: how many hundredths of the way the lower part goes with a bent knee while somebody walks. `sides`: for a wide
        skirt, between which angles round her (0 is in front) the front half gives way to the rear one. Of somebody who sits, one
        lies on the knees and the other on the floor: where they part within a hand's breadth, the lining comes out in scraps.
        `belt`: how deep the front joint at the belt lies. Deeper than usual, the lap lies lower, under the hands, while the cloth
        keeps its distance before the shins."""
        self.hinges(top, half, belt or front[1] * 0.6, rear[1] * 0.6, share)
        for side, m in (("left", 1), ("right", -1)):
            for name, (y, z), shin in (("Front", front, shins[0]), ("Back", rear, shins[1])):
                self.bones[f"{side}{name}Drop{shin}"] = ("hips", (half * m, y, z))
                self.bones[f"{side}{name}Hem"] = (f"{side}{name}Drop{shin}", (half * m, hem, z))

        def near(v):
            left, ahead = smooth(-0.085, 0.085, v[:, 0]), smooth(-0.09, 0.07, v[:, 2])
            if sides:
                ahead = smooth(sides[1], sides[0], np.degrees(np.arctan2(np.abs(v[:, 0]), v[:, 2] + 0.02)))
            out = {}
            for a, i in (("left", left), ("right", 1 - left)):
                for b, j, (y, _), shin in (("Front", ahead, front, shins[0]), ("Back", 1 - ahead, rear, shins[1])):
                    low = smooth(y + soft, y - soft, v[:, 1])
                    out[f"{a}{b}Follow{share}"], out[f"{a}{b}Drop{shin}"] = i * j * (1 - low), i * j * low
            return out

        return near

    # --- torso ---------------------------------------------------------------------

    def wrap(self, lo, hi, off, patch, rows=12, cols=41, span=(-180, 180), thick=None, weights=trunk, lining=None, uv=(0, 0, 1, 1)):
        """Clothing round the torso between two heights, which may change with the angle (degrees, 0 in front).

        `off(a, t)`: how far out, t 0 at the top. u runs from the right side over the front to the left.
        """
        a = np.linspace(span[0], span[1], cols)
        f = lambda g, *x: np.broadcast_to(g(*x) if callable(g) else g, np.broadcast(*x).shape).astype(float)
        t = np.linspace(0, 1, rows)[:, None]
        aa, tt = np.meshgrid(a, t[:, 0])
        top, low = f(hi, a), f(lo, a)
        y = top + (low - top) * t
        p = torso(aa * D, y, f(off, aa, tt))
        away = np.stack([np.zeros(rows), y.mean(1), np.zeros(rows)], 1)
        if thick:
            self.part.sheet(p, thick, patch, weights, uv, away=away, lining_patch=lining)
        else:
            self.part.grid(p, patch, weights, uv, away=away)
        return p

    def band(self, points, outs, width, thick, patch, weights, loop=False, uv=(0, 0, 1, 1), whole=False):
        """A flat strap along points; `outs` say which way its face looks. u goes along it. `whole`: its face shows the whole
        height of the patch, its edges next to nothing (without it, only the middle fifth)."""
        p, o = np.asarray(points, float), unit(outs)
        if loop:
            t = unit(np.roll(p, -1, 0) - np.roll(p, 1, 0))
            p, o, t = (np.vstack([x, x[:1]]) for x in (p, o, t))
        else:
            t = unit(np.gradient(p, axis=0))
        s = unit(np.cross(t, o))
        w, h = width / 2, thick
        section = [(-w, 0), (-w, h * 0.7), (-w * 0.8, h), (w * 0.8, h), (w, h * 0.7), (w, 0)]
        g = np.stack([p + s * x + o * y for x, y in section])
        self.part.grid(g, patch, weights, uv, away=p.mean(0) if loop else None, flip=False)
        if whole:
            st = self.part.chunks[-1][2][1]
            across = uv[1] + (uv[3] - uv[1]) * np.array([0, 0.02, 0.06, 0.94, 0.98, 1.0])
            st[:, 1] = np.repeat(across, len(p))
        if not loop:
            # Face outwards, whichever way the strap was drawn.
            chunk = self.part.chunks[-1]
            mid = chunk[1].reshape(6, len(p), 3)[2:4]
            if np.sum(mid * o[None]) < 0:
                chunk[1] = -chunk[1]
                chunk[3] = chunk[3][:, ::-1]
        return self

    def strap(self, path, width, thick, off, patch, weights=trunk, n=22, whole=False):
        """A strap over the torso through (angle, height) points."""
        fine = spline(np.asarray(path, float) * [1 / 60, 8], n) / [1 / 60, 8]
        spots = [on_torso(a * D, y, off) for a, y in fine]
        return self.band([s[0] for s in spots], [s[1][2] for s in spots], width, thick, patch, weights, whole=whole)

    def belt(self, y, width, thick, off, patch, tilt=0.0, weights=trunk, uv=(0, 0, 1, 1), whole=False):
        a = angles(49)[:-1]
        spots = [on_torso(b, y + tilt * math.sin(b), off) for b in a]
        return self.band([s[0] for s in spots], [s[1][2] for s in spots], width, thick, patch, weights, loop=True, uv=uv, whole=whole)

    def leg_belt(self, y, width, thick, off, patch, tilt=0.0, weights=leg, point=leg_point):
        a = angles(29)[:-1]
        p = np.array([point(b, y + tilt * math.cos(b), off) for b in a])
        c = np.array([leg_x(y), y, 0])
        out = (p - c) * [1, 0, 1]
        return self.band(p, out, width, thick, patch, weights, loop=True)

    def belt_end(self, patch, lining, y, a=(13.5, 21.5), up=0.030, long=0.150, off=0.057, sway=25):
        """The end of a belt that is too long: it goes over the belt between the angles `a` and hangs down from it."""
        aa, yy = np.meshgrid(np.linspace(*a, 4), np.linspace(y + up, y - long, 10))
        drop = np.clip(y - 0.03 - yy, 0, 1)
        g = np.array([[on_torso((b + sway * d) * D, max(h, y - 0.034), off)[0] + np.array([0, min(0, h - y + 0.034), 0.34 * d]) for b, h, d in zip(*row)] for row in zip(aa, yy, drop)])
        self.part.sheet(g, 0.005, patch, self.low, away=g.mean(1) - [0, 0, 0.1], lining_patch=lining)

    def orb_ring(self, angle, y, metal, hide, off=0.060):
        """A tab of leather on the belt, a ring in it, and three claws under the ring that carry an orb."""
        top, f = on_torso(angle * D, y, off)
        out = unit(f[2] * [1, 0, 1])
        side = np.cross([0, 1.0, 0], out)
        mid = top + out * 0.040 - np.array([0, 0.088, 0])
        self.part.tube(spline(np.array([top + [0, 0.026, 0], top + out * 0.012 + [0, 0.004, 0], top + out * 0.030 - [0, 0.032, 0], mid + [0, 0.056, 0] - out * 0.004]), 9), 0.014, hide, "hips", sides=6, flat=0.32, up=out)
        self.part.blob(top + out * 0.014 + [0, 0.004, 0], (0.0075, 0.0075, 0.005), metal, "hips", axes=np.stack([side, [0, 1.0, 0], out]), n=6)
        c = np.linspace(0, TAU, 25)[:-1]
        self.part.tube(mid + np.cos(c)[:, None] * side * 0.046 + np.sin(c)[:, None] * out * 0.046, 0.0048, metal, "hips", loop=True, up=(0, 1, 0), sides=6)
        for k in (0.5, 0.5 + TAU / 3, 0.5 + 2 * TAU / 3):
            way = side * math.cos(k) + out * math.sin(k)
            e = np.linspace(0, 1.25, 7)
            self.part.tube(mid + way * (0.046 * np.cos(e))[:, None] - np.array([0, 1.0, 0]) * (0.047 * np.sin(e))[:, None], np.linspace(0.0050, 0.0030, 7), metal, "hips", sides=5)
        e = np.linspace(0, math.pi, 11)
        self.part.tube(mid + side * (0.046 * np.cos(e))[:, None] + np.array([0, 1.0, 0]) * (0.054 * np.sin(e))[:, None], 0.0042, metal, "hips", sides=5)
        self.bones["orb"] = ("hips", tuple(float(v) for v in mid))

    def buckle(self, at, frame, w, h, patch, weights, r=0.0032):
        side, up, out = frame
        c = np.asarray(at) + out * r
        corner = [(-w, -h * 0.7), (-w, h * 0.7), (-w * 0.7, h), (w * 0.7, h), (w, h * 0.7), (w, -h * 0.7), (w * 0.7, -h), (-w * 0.7, -h)]
        self.part.tube([c + side * x + up * y for x, y in corner], r, patch, weights, sides=6, up=out, loop=True)
        self.part.tube([c - side * w, c + side * w * 0.6 + out * r], r * 0.7, patch, weights, sides=5, up=out)
        return self

    def knob(self, at, frame, r, patch, weights, deep=0.6):
        self.part.blob(np.asarray(at) + frame[2] * r * 0.2, (r, r, r * deep), patch, weights, axes=frame, n=6)
        return self

    def gem(self, at, frame, r, stone, rim, weights, tall=1.25):
        side, up, out = frame
        a = np.linspace(0, TAU, 13)[:-1]
        c = np.asarray(at) + out * 0.002
        self.part.tube([c + side * math.cos(b) * r * 1.12 + up * math.sin(b) * r * tall * 1.12 for b in a], r * 0.28, rim, weights, sides=6, up=out, loop=True)
        self.part.blob(c, (r, r * tall, r * 0.7), stone, weights, axes=frame, n=8)
        return self

    def fold_back(self, points, outs, width, thick, patch, weights):
        """A turned-back edge (a lapel, a cuff's flap): a strip of its own thickness from the edge
        `points`, laid over what is under it, `width` wide at each point, its free edge lifted."""
        p, o = np.asarray(points, float), unit(outs)
        s = unit(np.cross(unit(np.gradient(p, axis=0)), o))
        w = np.broadcast_to(np.asarray(width, float), (len(p),))[:, None]
        rows = [p + s * w * k + o * up for k, up in ((0, 0.001), (0.12, 0.009), (0.55, 0.012), (1, 0.013))]
        self.part.sheet(np.stack(rows), thick, patch, weights, away=p.mean(0) - o.mean(0) * 0.3)
        return self

    def pouch(self, a, y, off, size, stuff, clasp, tilt=0.0):
        at, frame = on_torso(a * D, y, off)
        frame = turn(frame[2], tilt) @ frame.T
        frame = frame.T
        w, h, d = size
        c = at + frame[2] * d
        near = lambda p: {"hips": np.full(len(p), 0.86), ("left" if at[0] > 0 else "right") + "UpperLeg": np.full(len(p), 0.14)}
        self.part.blob(c, (w, h, d), stuff, near, axes=frame, square=(0.5, 0.45), n=6)
        self.part.blob(c + frame[1] * h * 0.42 + frame[2] * d * 0.12, (w * 1.07, h * 0.62, d * 1.02), self.plain(LEATHER_DARK), near, axes=frame, square=(0.6, 0.5), n=6)
        self.knob(c + frame[2] * d * 1.12, frame, w * 0.2, clasp, near)
        return self

    # --- cloth that hangs ------------------------------------------------------------

    def chains(self, name, rows, spread, own_parent=None, **spring):
        """Swinging bones under a hanging cloth. `rows[k]`: chain k's joints from top to bottom,
        `spread(p)`: where a point is, as (chain, joint) in fractions; `own_parent`: the bone each
        chain hangs on, where they differ. Returns weights."""
        names = []
        for k, chain in enumerate(rows):
            own = [f"{self.name}:{name}{k}-{i}" for i in range(len(chain))]
            for i, at in enumerate(chain):
                self.bones[own[i]] = ((own_parent[k] if own_parent else spring.get("parent", "hips")) if i == 0 else own[i - 1], tuple(map(float, at)))
            self.springs.append({"joints": own, **{k2: v for k2, v in spring.items() if k2 != "parent"}})
            names.append(own)
        parent = spring.get("parent", "hips")

        def weights(p):
            c, j = spread(p)
            last = len(names[0]) - 2
            hold = np.clip(1 - j * 2.0, 0, 1)
            j = np.clip(j - 0.5, 0, last)
            out = {parent: hold}
            for k, own in enumerate(names):
                for i in range(last + 1):
                    w = np.clip(1 - np.abs(c - k), 0, 1) * np.clip(1 - np.abs(j - i), 0, 1) * (1 - hold)
                    if w.any():
                        out[own[i]] = w
            return out

        return weights

    def skirt(self, name, top, long, patch, lining, span=(-180, 180), off=0.014, flare=0.12, pleats=9, deep=0.012, rows=16, cols=61, swing=True, cut=None, back=None, thick=0.004, open_out=0.0, stiff=2.6):
        """Cloth from the waist down. `cut(a)`: how much longer or shorter it is at an angle (1 whole)."""
        a = np.linspace(span[0], span[1], cols)
        t = np.linspace(0, 1, rows)
        aa, tt = np.meshgrid(a, t)
        length = long * (cut(aa) if cut else 1)
        y = top - length * tt
        d = np.maximum(top - y, 0)
        half = curve([0, 0.08, 0.16, 0.6], [0.140, 0.162, 0.170, 0.170])(d) + off + flare * d
        front = curve([0, 0.08, 0.16, 0.6], [0.090, 0.100, 0.104, 0.104])(d) + off + flare * d * 0.75
        rear = curve([0, 0.08, 0.16, 0.6], [0.092, 0.112, 0.120, 0.120])(d) + off + (back or flare) * d
        fold = deep * smooth(0.05, 0.9, tt) * np.cos(aa * D * pleats)
        x, z = ring(aa * D, half + fold, front + fold, rear + fold, 2.15)
        if open_out:
            edge = np.exp(-(((np.abs(aa) - min(abs(span[0]), abs(span[1]))) / 16) ** 2))
            z = z + edge * open_out * tt**1.3
            x = x + np.sign(aa) * edge * open_out * 0.8 * tt**1.3
        p = np.stack([x, y, z], -1)
        away = np.stack([t * 0, y.mean(1), t * 0], 1)
        if swing:
            ks = np.linspace(span[0], span[1], 9 if span[1] - span[0] > 300 else 7)
            closed = span[1] - span[0] >= 359
            if closed:
                ks = ks[:-1]
            rows_ = []
            for k in ks:
                col = int(np.argmin(np.abs(a - k)))
                rows_.append([p[int(r * (rows - 1)), col] * [1, 1, 1] - [0, 0, 0] for r in (0.12, 0.42, 0.72, 1.0)])

            def spread(q):
                ang = (np.degrees(np.arctan2(q[:, 0], q[:, 2])) - span[0]) % 360 + span[0]
                if not closed:  # the rim of the opening may lean a little over it
                    ang = np.where(ang > span[1] + (360 - span[1] + span[0]) / 2, ang - 360, ang)
                c = (ang - span[0]) / (ks[1] - ks[0])
                full = long * (cut(ang) if cut else 1)
                return np.clip(c, 0, len(ks) - (0 if closed else 1)), np.clip((top - q[:, 1]) / full, 0, 1) * 3.4

            # In front the cloth goes with the thigh under it, or a step would push through.
            near = [(k + 180) % 360 - 180 for k in ks]
            hold = ["hips" if abs(k) > 80 or abs(k) < 8 else ("left" if k > 0 else "right") + "UpperLeg" for k in near]
            w = self.chains(name, rows_, spread, hold, stiff=stiff, gravity=0.4, drag=0.35, radius=0.02)
            if closed:
                inner = w

                def w(q):
                    out = inner(q)
                    # The last chain is followed by the first.
                    ang = (np.degrees(np.arctan2(q[:, 0], q[:, 2])) - span[0]) % 360 + span[0]
                    c = (ang - span[0]) / (ks[1] - ks[0])
                    over = np.clip(c - (len(ks) - 1), 0, 1)
                    shifted = inner(np.stack([np.sin(span[0] * D + 1e-4) * np.ones(len(q)), q[:, 1], np.cos(span[0] * D + 1e-4) * np.ones(len(q))], 1))
                    keys = set(out) | set(shifted)
                    return {n: out.get(n, 0) * np.where(over > 0, 1, 1) + shifted.get(n, 0) * over * (n != "hips") for n in keys}

        else:

            def w(q):
                down = np.clip((top - q[:, 1]) / 0.5, 0, 1)
                left = 0.5 + np.clip(q[:, 0] * 4, -0.5, 0.5)
                legs = down * 0.75
                return {"hips": 1 - legs, "leftUpperLeg": legs * left, "rightUpperLeg": legs * (1 - left)}

        self.part.sheet(p, thick, patch, w, away=away, lining_patch=lining)
        return p

    def cape(self, name, long, patch, lining, top=1.372, wide=0.15, low=0.30, cols=33, rows=22, stand=0.035, deep=0.016, stiff=1.7):
        u = np.linspace(-1, 1, cols)
        t = np.linspace(0, 1, rows)
        uu, tt = np.meshgrid(u, t)
        w = wide + (low - wide) * tt**0.8
        x = uu * w
        y = top + 0.012 * (1 - tt) * (1 - uu**2) - long * tt - 0.02 * np.abs(uu) * (1 - tt)
        z = -0.105 - stand * smooth(0, 0.2, tt) - 0.13 * tt**1.2 + 0.095 * np.abs(uu) ** 2.2 * (1 - 0.45 * tt)
        z = z - deep * smooth(0.02, 0.6, tt) * np.cos(uu * 3.5 * math.pi)
        p = np.stack([x, y, z], -1)
        ks = np.linspace(-1, 1, 5)
        rows_ = [[p[int(r * (rows - 1)), int(round((k + 1) / 2 * (cols - 1)))] for r in (0.06, 0.28, 0.52, 0.76, 1.0)] for k in ks]

        def spread(q):
            tq = np.clip((top - q[:, 1]) / long, 0, 1)
            wq = wide + (low - wide) * tq**0.8
            return np.clip((q[:, 0] / wq + 1) * 2, 0, 4), tq * 4.4

        wgt = self.chains(name, rows_, spread, parent="chest", stiff=stiff, gravity=0.45, drag=0.35, radius=0.03)
        self.part.sheet(p, 0.005, patch, wgt, away=(0, 1.0, 0.6), lining_patch=lining)
        return p

    def mantle(self, patch, lining, drop=0.2, span=(-164, 164), wide=1.0, dip=None, cols=57, rows=12, thick=0.005, folds=0.006):
        """A short cape over both shoulders, worn over hanging arms. The opening is in front (the span leaves it out)."""
        a = np.linspace(span[0], span[1], cols) + 180  # from the back
        t = np.linspace(0, 1, rows)
        aa, tt = np.meshgrid(a, t)
        d = tt * drop * (dip(aa) if dip else 1)
        shape = curve(
            [0, 0.015, 0.035, 0.065, 0.11, 0.17, 0.25, 0.34],
            [[0.066, 0.058, 0.07], [0.102, 0.072, 0.09], [0.148, 0.092, 0.108], [0.19, 0.112, 0.122], [0.216, 0.128, 0.132], [0.23, 0.138, 0.142], [0.242, 0.146, 0.154], [0.25, 0.152, 0.166]],
        )(d)
        f = folds * smooth(0.3, 1, tt) * np.cos(aa * D * 11)
        x, z = ring(aa * D, shape[..., 0] * wide + f, shape[..., 1] * wide + f, shape[..., 2] * wide + f, 2.25)
        p = np.stack([x, 1.412 - d, z - 0.012], -1)

        def w(q):
            side = smooth(0.12, 0.22, np.abs(q[:, 0])) * smooth(1.38, 1.27, q[:, 1]) * 0.35
            left = q[:, 0] > 0
            return {"chest": 1 - side, "leftUpperArm": side * left, "rightUpperArm": side * ~left}

        # Held to the body, not to the arms: these are modelled stretched out.
        self.part.sheet(p, thick, patch, "chest", away=np.stack([t * 0, p[..., 1].mean(1) - 0.05, t * 0], 1), lining_patch=lining)
        return p

    def collar(self, patch, lo=1.392, hi=1.452, r0=0.062, r1=0.058, gap=12, thick=0.005, flare=0.0, point=0.0, lining=None, weights=None):
        """A standing collar, open in front by `gap` degrees each side."""
        a = np.linspace(gap, 360 - gap, 35)
        t = np.linspace(0, 1, 6)
        aa, tt = np.meshgrid(a, t)
        r = r1 + flare * smooth(0.4, 0, tt) + (r0 - r1) * tt
        top = hi + point * np.exp(-((np.minimum(aa, 360 - aa) - gap) / 22) ** 2)
        y = top + (lo - top) * tt
        x, z = ring(aa * D, r, r * 0.98, r * 1.1, 2)
        p = np.stack([x, y, z - 0.014 - 0.1 * (y - 1.4) * 0.2], -1)
        w = weights or (lambda q: {"chest": 1 - 0.6 * smooth(1.40, 1.45, q[:, 1]), "neck": 0.6 * smooth(1.40, 1.45, q[:, 1])})
        self.part.sheet(p, thick, patch, w, away=np.stack([t * 0, y.mean(1), t * 0 - 0.016], 1), lining_patch=lining)
        return p

    def hood(self, patch, lining, big=1.0, end=150):
        """A hood let down: a thick roll round the neck and its bag on the back."""
        path = []
        radii = []
        for b in np.linspace(-end, end, 23):
            c = math.cos(b * D)  # 1 at the back
            path.append([math.sin(b * D) * 0.092, 1.398 + 0.012 * c + 0.0 * b, -0.02 - c * 0.082 - 0.0])
            radii.append((0.019 + 0.019 * smooth(-0.6, 1, c)) * big)
        path = np.array(path)
        path[:, 1] -= 0.045 * smooth(100, 150, np.abs(np.linspace(-end, end, 23)))
        path[:, 2] += 0.012 * smooth(100, 150, np.abs(np.linspace(-end, end, 23)))
        self.part.tube(path, radii, patch, "chest", sides=12, up=(0, 1, 0), flat=1.05)
        a = np.linspace(-1, 1, 17)
        t = np.linspace(0, 1, 10)
        aa, tt = np.meshgrid(a, t)
        w = 0.105 * np.cos(np.clip(tt, 0, 1) * 1.45) ** 0.8 * big
        p = np.stack([aa * w, 1.40 - 0.17 * tt * big, -0.098 - (0.045 * np.sin(np.clip(tt * 1.1 + 0.15, 0, 1) * math.pi) + 0.012) * np.sqrt(np.clip(1 - aa**2, 0, 1)) * big], -1)
        self.part.sheet(p, 0.006, patch, "chest", away=(0, 1.32, 0), lining_patch=lining)
        return self

    # --- armour plates ------------------------------------------------------------------

    def hang(self, p):
        """From a frame where the arm hangs (out, up, forward from the shoulder) to the rest pose."""
        p = np.asarray(p, float)
        return np.stack([SHOULDER[0] - p[..., 1], SHOULDER[1] + p[..., 0], SHOULDER[2] + p[..., 2]], -1)

    def dome(self, radii, deg, patch, thick=0.004, pole=(0.82, 0.57, 0), centre=(0, 0, 0), weights="leftUpperArm", inner=0, ridge=0.0, lip=0.0, frame=None, rows=9):
        """A cap over the shoulder, from its pole down to `deg` degrees; from `inner` on, only a band of it."""
        k = unit(pole)
        i = unit(np.cross((0, 0, 1), k))
        j = np.cross(k, i)
        b = np.linspace(0, TAU, 33)
        c = np.linspace(inner * D if inner else 0.02, deg * D, rows)
        bb, cc = np.meshgrid(b, c)
        r = 1 + ridge * np.exp(-((np.sin(bb) / 0.16) ** 2)) * np.sin(cc) + lip * smooth(deg * D * 0.86, deg * D, cc)
        q = (
            k * (np.cos(cc) * r)[..., None]
            + i * (np.sin(cc) * np.cos(bb) * r)[..., None]
            + j * (np.sin(cc) * np.sin(bb) * r)[..., None]
        ) * np.asarray(radii) + np.asarray(centre)
        place = frame or self.hang
        self.part.sheet(place(q), thick, patch, weights, (0, 0, 1, 1), away=place(np.asarray(centre, float)[None])[0], lining_patch=self.plain("#3f454e"))
        return q

    def rim(self, points, r, patch, weights, loop=True, up=(0, 1, 0)):
        self.part.tube(points[:-1] if loop else points, r, patch, weights, sides=6, up=up, loop=loop)
        return self


# --- paint ----------------------------------------------------------------------------------


def metal(p, bright=1.0, bands=1, curve_=0.0):
    """Polished plates. The game's shader draws their light and dark; painted are a slope to the ground and a glint."""

    def light(u, v):
        x = (v * bands + curve_ * np.cos((u - 0.5) * TAU)) % 1.0 if bands > 1 or curve_ else v
        g = 1.08 - 0.2 * x
        glint = np.exp(-(((u + 0.35 * v - 0.62) / 0.022) ** 2)) + 0.7 * np.exp(-(((u + 0.35 * v - 0.69) / 0.009) ** 2))
        return (g + 0.16 * glint) * bright

    return p.shade(light)


def weave(p, seed=0, amount=0.028):
    """The unevenness of cloth: soft patches, no pattern."""
    rng = np.random.default_rng(seed)
    small = rng.normal(0, 1, (max(4, p.h // 40), max(4, p.w // 40)))
    small[:, -1] = small[:, 0]  # it goes round
    from PIL import Image

    big = np.asarray(Image.fromarray(small.astype(np.float32), "F").resize((p.w, p.h), Image.Resampling.BICUBIC))
    return p.shade(1 + big * amount)


def wear(p, seed=0, colour=LEATHER_PALE, n=26):
    """Scuffs on leather."""
    rng = np.random.default_rng(seed)
    for _ in range(n):
        u, v = rng.uniform(0.02, 0.98, 2)
        l = rng.uniform(0.01, 0.04)
        b = rng.uniform(-0.6, 0.6)
        p.line([(u, v), (u + l * math.cos(b), v + l * math.sin(b))], 0.003, colour)
    return p.soften(0.8)


def stitches(p, points, colour, width=0.004, n=40, gap=0.45):
    pts = spline(points, n * 2 + 1)
    for i in range(0, n * 2, 2):
        q = pts[i] + (pts[i + 1] - pts[i]) * (1 + gap - 0.45)
        p.line([tuple(pts[i]), tuple(q)], width, colour)
    return p


def seam(p, points, dark=0.5, width=0.005):
    lines = [(points, width * p.w)]
    return p.creases(lines, dark, 1.3)


def pale(p):
    """White cloth: its folds are drawn lighter."""
    return min(p.rgb.getpixel((0, 0))) > 170 and p.mask.getpixel((0, 0))[:3] == (0, 0, 0)


def folds_round(p, seed, n=7, dark=0.74, v=(0.05, 0.95), slant=0.12, width=16):
    """Creases across a sleeve or a leg."""
    rng = np.random.default_rng(seed)
    out = []
    for _ in range(n):
        u, w = rng.uniform(0, 1), rng.uniform(*v)
        l = rng.uniform(0.14, 0.34)
        s = rng.uniform(-slant, slant)
        out.append(([(u, w), (u + l / 2, w + s * 0.3 + 0.02), (u + l, w + s)], width * 0.6 * rng.uniform(0.6, 1.2)))
    return p.creases(out, 1 - (1 - dark) * (0.45 if pale(p) else 0.8), 2.2)


def pleats_paint(p, k, span=360, dark=0.68, top=0.05):
    """Shade in the valleys of a skirt's pleats (see Suit.skirt)."""

    def light(u, v):
        c = np.cos((u - 0.5) * span * D * k)
        return 1 - (1 - dark) * smooth(top, 0.75, v) * smooth(0.15, -0.95, c) + 0.05 * smooth(0.7, 1, c)

    return p.shade(light)


def scrolls(p, a, b, size, n, colour=GOLD, edge=LEATHER_DARK, flip=False):
    """Gold tendrils that curl left and right of a line from a to b, drawn over a dark edge."""
    k = np.array([p.w, p.h], float)
    a, b = np.array(a) * k, np.array(b) * k
    along = (b - a) / n
    d = along / np.linalg.norm(along)
    side = np.array([-d[1], d[0]]) * (-1 if flip else 1)
    size = size * p.w
    curls = []
    for i in range(n):
        m = 1 if i % 2 else -1
        q = a + along * (i + 0.5)
        t = np.linspace(0, 1, 26)
        turn_, r = t * 1.45 * TAU, size * 0.46 * (1 - 0.82 * t)
        c = q + side * m * size * 0.3
        curl = c + np.outer(np.cos(turn_) * r, -side * m) + np.outer(np.sin(turn_) * r, d)
        curls.append((np.vstack([q - along * 0.55, q - along * 0.25 - side * m * size * 0.16, curl]), 1.0))
        curls.append((np.array([q + d * size * 0.1, q + d * size * 0.34 - side * m * size * 0.3, q + d * size * 0.62 - side * m * size * 0.62]), 1.5))
    for wide, ink_ in ((0.2, edge), (0.11, colour)):
        for pts, fat in curls:
            p.line(pts / k, max(1.0, wide * fat * size * (0.8 if fat > 1 else 1)) / p.w, ink_)


def ease(s, start, much):
    """Light falls on cloth made since `start` as on one plain shape: a few large shades, not one a fold."""
    for chunk in s.part.chunks[start:]:
        out = unit(chunk[0] * [1, 0, 1] + [0, 1e-6, 0.012])
        facing = np.sign(np.einsum("ij,ij->i", out, chunk[1]))[:, None]
        chunk[1] = unit(chunk[1] * (1 - much) + out * facing * much)


def key_pattern(p, u0, u1, v0, v1, colour, n, line=0.004):
    """A simple angular braid between two heights."""
    for i in range(n):
        a, b = u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n
        m = (a + b) / 2
        p.line([(a, v1), (m, v0), (b, v1)], line, colour)
        p.dot(m, v1 - (v1 - v0) * 0.18, line * 1.3, colour)
    return p


# --- things most outfits share ------------------------------------------------------------------


def bare_hands(s):
    skin = s.patch(120, 120, (SKIN, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    m = s.part.mark()
    hand(s.part, skin)
    s.part.mirror(m)


def gloves(s, colour, cuff=None, long=0.07, wide=0.012, trim=None):
    leather = s.patch(180, 180, colour).shade(lambda u, v: 1.05 - 0.2 * np.abs(u - 0.5))
    leather.creases([([(0.1, 0.4 + 0.12 * k), (0.5, 0.42 + 0.12 * k), (0.9, 0.4 + 0.12 * k)], 5) for k in range(4)], 0.75, 2)
    m = s.part.mark()
    hand(s.part, leather, 0.0022)
    if cuff:
        c = s.patch(260, 130, cuff)
        c.shade(lambda u, v: 1.08 - 0.25 * v)
        if trim:
            c.rect(0, 0, 1, 0.16, trim)
            c.rect(0, 0.84, 1, 0.95, trim)
        else:
            stitches(c, [(0, 0.14), (0.5, 0.14), (1, 0.14)], LEATHER_PALE, 0.006, 30)
        x = np.array([WRIST[0] - long, WRIST[0] - long * 0.7, WRIST[0] - long * 0.3, WRIST[0] + 0.004, WRIST[0] + 0.012])
        sleeve(s.part, x, [wide, wide * 0.92, wide * 0.6, 0.004, 0.0], c, cap=False)
        # Its mouth, dark inside.
        sleeve(s.part, x[:2], [wide, 0.0], s.plain(DARK), cap=False)
    s.part.mirror(m)


def legs(s, colour, puff=0.0, low=0.1, seed=4, dark=0.72, stripe=None, cols=25, rows=13):
    p = s.patch(300, 480, colour)
    weave(p, seed)
    folds_round(p, seed, 9, dark, (0.3, 0.95), 0.1, 15)
    p.creases([([(0.42 + 0.08 * k, 0.0), (0.45 + 0.05 * k, 0.14)], 12) for k in range(4)], 0.8, 6)
    p.shade(lambda u, v: 1 - 0.22 * smooth(0.18, 0.0, np.abs(u - 0.25)))  # between the legs
    if stripe:
        p.rect(0.73, 0, 0.77, 1, stripe)
    y = np.concatenate([np.linspace(0.945, 0.56, rows), np.linspace(0.53, low, rows)])
    bag = lambda yy: 0.004 + puff * np.exp(-(((yy - 0.47) / 0.085) ** 2)) + 0.5 * puff * smooth(0.5, 0.8, yy) * smooth(0.95, 0.85, yy)
    m = s.part.mark()
    trouser(s.part, y, bag(y), p, push=lambda a, yy: 0.0022 * np.sin(yy * 95 + 2 * a) * smooth(0.7, 0.45, yy), cols=cols)
    s.part.mirror(m)
    seat = s.patch(300, 120, colour)
    weave(seat, seed + 1)
    seat.shade(lambda u, v: 1 - 0.10 * smooth(0.30, 0.85, v))  # as dark between the legs as they are
    shell(s.part, np.linspace(1.03, 0.842, 9), 0.004, seat, weights=lambda q: hip_weights(q))
    return p


def fold(u0, v0, u1, v1, thick):
    """A hard fold across a leg: thick where it is pinched, at the first end, running out to a point at the other."""
    t = np.linspace(0, 1, 10)
    u, v = u0 + (u1 - u0) * t, v0 + (v1 - v0) * t + 0.35 * thick * np.sin(t * math.pi)
    h = thick * (1 - t) ** 0.7
    return [*zip(u, v), *zip(u[::-1], (v + h)[::-1])]


def drawn_folds(s, leg_p, boot_p, top):
    """Draws the few folds an animator would: long, slanting and tapered, at the knee, over the boot and at the ankle,
    others on the right leg than on the left. `top` is the boot's height."""
    knee, tuck = 0.53, 0.5 + 0.5 * (0.53 - top) / 0.43
    sides = (
        [(0.80, knee - 0.075, 0.36, knee + 0.035, 0.030), (0.34, knee + 0.02, 0.60, knee + 0.105, 0.024), (0.70, tuck - 0.10, 0.40, tuck - 0.01, 0.026)],
        [(0.28, knee - 0.06, 0.66, knee + 0.06, 0.028), (0.82, knee + 0.03, 0.52, knee + 0.10, 0.022), (0.32, tuck - 0.12, 0.56, tuck - 0.02, 0.022)],
    )
    right = s.patch(leg_p.w, leg_p.h, WOOL)
    right.rgb, right.mask = leg_p.rgb.copy(), leg_p.mask.copy()
    right._draw()
    for p, at in zip((leg_p, right), sides):
        tone(p, [fold(*q) for q in at], (0.80, 0.80, 0.80))
    other = False
    for c in s.part.chunks:
        if c[2][0] is leg_p:
            if other:  # the mirrored twin
                c[2] = (right, c[2][1])
            other = not other
    ankle = [(0.82, 0.47, 0.48, 0.555, 0.034), (0.20, 0.555, 0.50, 0.61, 0.026)]
    tone(boot_p, [fold(*q) for q in ankle], (0.76, 0.76, 0.76))
    boot_p.rect(0, 0.93, 1, 1, SOLE)


def hip_weights(q):
    low = smooth(0.93, 0.84, q[:, 1]) * 0.5
    left = 0.5 + np.clip(q[:, 0] * 5, -0.5, 0.5)
    w = trunk(q)
    return {"hips": w["hips"] * (1 - low), "chest": w["chest"], "leftUpperLeg": low * left, "rightUpperLeg": low * (1 - left)}


def boots(s, colour, top=0.36, off=0.006, sole=LEATHER_DARK, cuff=None, cuff_drop=0.07, straps=(), clasp=None, laces=False, trim=None, seed=8, wide=0.0, cols=25, rows=22, drawn=False):
    p = s.patch(340, 460, colour)
    weave(p, seed, 0.06)
    v_ankle = 0.52
    p.creases([([(0.2, v_ankle + 0.05 * k), (0.5, v_ankle + 0.02 + 0.05 * k), (0.8, v_ankle + 0.05 * k)], 13) for k in range(3)], 0.68, 5)
    p.shade(lambda u, v: 1.06 - 0.2 * smooth(0.8, 1, v))
    seam(p, [(0.27, 0.02), (0.27, 0.5), (0.22, 0.75)], 0.55)
    seam(p, [(0.73, 0.02), (0.73, 0.5), (0.78, 0.75)], 0.55)
    if trim:
        p.rect(0, 0, 1, 0.05, trim)
        p.line([(0.5, 0.05), (0.5, 0.45)], 0.02, trim)
    if laces:
        for k in range(6):
            v = 0.08 + 0.065 * k
            p.line([(0.45, v), (0.55, v + 0.05)], 0.01, LINEN)
            p.line([(0.55, v), (0.45, v + 0.05)], 0.01, LINEN)
    m = s.part.mark()
    out = lambda y: off + wide * smooth(0.2, top, y)
    boot(s.part, top, out, p, push=lambda a, y: 0.0018 * np.sin(y * 150) * np.exp(-(((y - 0.13) / 0.04) ** 2)), cols=cols, rows=rows)
    # The sole, a little wider than the foot.
    tread = s.plain(sole)
    y = np.array([0.02, 0.019, 0.004, 0.0])
    aa, yy = np.meshgrid(angles(25), y)
    oo = np.array([off - 0.002, off + 0.004, off + 0.004, off - 0.01])[:, None]
    g = boot_point(aa, yy, oo)
    g = np.concatenate([g, np.repeat(g[-1].mean(0)[None, None], 25, 1)])
    s.part.grid(g, tread, "leftFoot", away=(ANKLE[0], 0.012, 0.03))
    if cuff:
        c = s.patch(340, 110, cuff).shade(lambda u, v: 1.1 - 0.25 * v)
        if trim:
            c.rect(0, 0.78, 1, 0.95, trim)
        else:
            if drawn:
                c.rect(0, 0.9, 1, 1, SOLE)
                pen(c, [[(0, 0.16), (0.5, 0.2), (1, 0.16)]], 5, (0.45, 0.45, 0.45))
            stitches(c, [(0, 0.78 if drawn else 0.85), (0.5, 0.78 if drawn else 0.85), (1, 0.78 if drawn else 0.85)], LEATHER_PALE, 0.005, 36)
        ys = np.array([top - 0.004, top + 0.008, top + 0.004, top - cuff_drop * 0.5, top - cuff_drop])
        aa, yy = np.meshgrid(angles(25), ys)
        o = np.array([out(top) - 0.001, out(top) + 0.004, out(top) + 0.012, out(top) + 0.014, out(top) + 0.017])[:, None]
        dip = 0.012 * np.cos(aa) * np.array([1, 1, 1, 1, 1.8])[:, None]
        g = boot_point(aa, yy + dip, o)
        s.part.grid(g, c, leg, away=np.stack([leg_x(ys), ys, ys * 0], 1))
        s.part.grid(g[-1:] * 1.0 + np.array([[[0, 0, 0]], [[0, 0.004, 0]]]) - np.stack([np.zeros_like(g[-1]), unit((g[-1] - [leg_x(top), 0, 0]) * [1, 0, 1]) * 0.006]), s.plain(DARK), leg)
    strap = s.plain(LEATHER_DARK)
    for y0, tilt in straps:
        s.leg_belt(y0, 0.016, 0.0035, out(y0) + 0.0035, strap, tilt, point=boot_point)
        if clasp:
            b = 38 * D
            at = boot_point(b, y0 + tilt * math.cos(b), out(y0) + 0.007)
            o = unit((at - [leg_x(y0), y0, 0]) * [1, 0, 1])
            side = unit(np.cross((0, 1, 0), o))
            s.buckle(at, (side, np.array([0, 1.0, 0]), o), 0.008, 0.010, clasp, leg, 0.0022)
    s.part.mirror(m)
    return p


def shirt(s, colour, off=0.006, lo=0.98, hi=1.41, seed=2, vee=None):
    p = s.patch(560, 330, colour)
    weave(p, seed)
    p.creases([([(0.36, 0.42), (0.42, 0.62), (0.40, 0.9)], 14), ([(0.64, 0.42), (0.58, 0.62), (0.60, 0.9)], 14), ([(0.12, 0.5), (0.15, 0.75), (0.1, 0.95)], 16), ([(0.88, 0.5), (0.85, 0.75), (0.9, 0.95)], 16)], 0.9 if pale(p) else 0.8, 3.5)
    s.wrap(lo, (lambda a: hi - vee * np.exp(-((a / 13) ** 2))) if vee else hi, off, p, rows=18, cols=49)
    return p


def sleeves(s, colour, off=0.008, to=0.606, end=0.0, puff=0.0, seed=6, trim=None, flare=0.0, band=0.09):
    p = s.patch(320, 420, colour)
    weave(p, seed)
    folds_round(p, seed, 10, 0.72, (0.12, 0.9), 0.1, 14)
    if trim:
        p.rect(0, 1 - band, 1, 1, trim)
    x = np.concatenate([np.linspace(0.153, 0.362, 10), np.linspace(0.377, to, 13)])
    o = off + puff * smooth(0.157, 0.247, x) * smooth(to, to - 0.12, x) + flare * smooth(ELBOW[0], to, x) ** 1.5 + end * smooth(to - 0.05, to, x)
    m = s.part.mark()
    sleeve(s.part, x, o, p, push=lambda a, xx: 0.0022 * np.sin(xx * 110 + np.cos(a) * 2) * smooth(0.187, 0.327, xx))
    if flare or end > 0:
        # The mouth of the sleeve, seen from inside.
        xi = np.array([to, to - 0.03, to - 0.07])
        q = sleeve(s.part, xi, [o[-1], o[-1] - 0.004, 0.0], s.plain((p_dark(colour))), cap=False)
        c = s.part.chunks[-1]
        c[1], c[3] = -c[1], c[3][:, ::-1]
    s.part.mirror(m)
    return p


def p_dark(colour):
    return (colour[0], 110) if isinstance(colour, tuple) else DARK


# --- the outfits ---------------------------------------------------------------------------------------


def lined(s, colour, cloth, knee, long=0.12):
    """The lining of a round skirt. Where it folds beside a raised knee, at `knee` of its height, a sliver of the lining
    turns outward (scene/models/lap.ts): there it has the colour of the cloth, so that no hole seems to be in it."""
    p = s.patch(360, 200, colour)
    p.shade(lambda u, v: 1.32 - 0.27 * v)
    for u in (0.25, 0.75):
        p.rect(u - 0.055, knee - long, u + 0.055, knee + long, cloth)
    p.shade(lambda u, v: 0.80 + 0 * v)
    return p


def plain_clothes(s):
    """What is under the armour: a linen shirt, wool trousers, soft shoes."""
    shirt(s, LINEN, vee=0.07, lo=0.93)
    sleeves(s, LINEN, off=0.009, to=0.587, puff=0.006)
    s.collar(s.patch(240, 60, LINEN), lo=1.385, hi=1.418, r0=0.07, r1=0.066, gap=22)
    trousers = legs(s, WOOL, puff=0.008)
    belt = s.patch(400, 40, LEATHER)
    s.belt(1.005, 0.03, 0.004, 0.009, belt)
    at, f = on_torso(0, 1.005, 0.014)
    s.buckle(at, f, 0.013, 0.015, s.plain(IRON, "metal"), trunk)
    drawn_folds(s, trousers, boots(s, BOOT, top=0.2, laces=True, sole=SOLE), 0.2)
    bare_hands(s)


def cloth_common(s):
    """An apprentice's tunic: one piece, a rope of a sash, a plain hood."""
    shirt(s, LINEN, 0.004, lo=1.2)
    p = s.patch(620, 330, (MAIN, 196))
    weave(p, 12)
    p.creases([([(0.38, 0.35), (0.44, 0.6), (0.42, 1)], 16), ([(0.62, 0.35), (0.56, 0.6), (0.58, 1)], 16), ([(0.14, 0.5), (0.18, 0.8), (0.13, 1)], 18), ([(0.86, 0.5), (0.82, 0.8), (0.87, 1)], 18)], 0.76, 3.5)
    for m in (-1, 1):
        p.line([(0.5 + m * 0.012, 0), (0.5 + m * 0.012, 0.36), (0.5, 0.42)], 0.007, (TRIM, 180))
    s.wrap(1.0, lambda a: 1.395 - 0.05 * np.exp(-((a / 12) ** 2)), 0.012, p, rows=18, cols=49)
    sleeves(s, (MAIN, 190), off=0.014, to=0.572, puff=0.01, end=0.008, trim=(TRIM, 170), band=0.06)
    k = s.patch(860, 300, (MAIN, 194))
    weave(k, 13)
    pleats_paint(k, 9)
    k.rect(0, 0.9, 1, 0.95, (TRIM, 176)).rect(0, 0.95, 1, 1, (MAIN, 112))
    s.skirt("skirt", 1.03, 0.40, k, s.plain((MAIN, 110)), flare=0.16, deep=0.011, cut=lambda a: 1 - 0.0 * a)
    sash = s.patch(500, 60, (TRIM, 184))
    sash.creases([([(0, 0.3), (0.5, 0.42), (1, 0.3)], 8), ([(0, 0.7), (0.5, 0.6), (1, 0.7)], 8)], 0.65, 3)
    s.belt(1.035, 0.052, 0.008, 0.016, sash, tilt=0.004)
    tail_of_sash(s, sash, 34, 0.24)
    hoodc = s.patch(300, 160, (MAIN, 180))
    folds_round(hoodc, 5, 8, 0.7, slant=0.2)
    s.hood(hoodc, s.plain((MAIN, 100)), 0.9)
    trousers = legs(s, WOOL, puff=0.01)
    b = boots(s, BOOT, top=0.27, cuff=BOOT_CUFF, cuff_drop=0.045, straps=((0.15, 0),), clasp=s.plain(IRON, "metal"), sole=SOLE, drawn=True)
    drawn_folds(s, trousers, b, 0.27)
    bare_hands(s)


def tail_of_sash(s, patch, a, long, wide=0.034, uv=(0.1, 0, 0.5, 1), n=2):
    """The knot of a sash and its hanging ends."""
    at, f = on_torso(a * D, 1.035, 0.026)
    s.part.blob(at, (0.02, 0.022, 0.014), patch, "hips", axes=f, n=8)
    for k in range(n):
        t = np.linspace(0, 1, 10)
        b = a + (k * 10 - 3)
        rows = []
        for ti in t:
            q, g = on_torso(b * D, 1.03, 0.026)
            side = g[0]
            c = q + np.array([0.0, -long * (1 - 0.18 * k) * ti, 0]) + g[2] * (0.012 + 0.075 * ti + 0.006 * math.sin(ti * 7)) + side * (0.035 * k - 0.01) * ti
            w = wide * (0.42 + 0.58 * ti**0.6) / 2
            rows.append([c + side * w * x + g[2] * 0.004 * math.sin(x * 2.4 + ti * 5) for x in np.linspace(-1, 1, 5)])
        side_leg = "leftUpperLeg" if a > 0 else "rightUpperLeg"
        s.part.sheet(rows, 0.003, patch, lambda q: {"hips": 1 - 0.7 * np.clip((1.03 - q[:, 1]) / 0.3, 0, 1), side_leg: 0.7 * np.clip((1.03 - q[:, 1]) / 0.3, 0, 1)}, (0.3, 0.05, 0.36, 0.95), (0.3, 0.05, 0.36, 0.95), away=(0, 0.9, 0))


def cloth_rare(s):
    """A magister's long coat: split, edged and lined, with a short cape held by a stone."""
    gold, stone = s.plain(GOLD, "metal"), s.plain((TRIM, 210), "gem")
    inner = shirt(s, "#efe9e0", 0.004, lo=0.98)
    # The coat's body, open on the shirt, with frogged edges.
    p = s.patch(660, 340, (MAIN, 200))
    weave(p, 21, 0.035)
    p.creases([([(0.36, 0.4), (0.41, 0.7), (0.39, 1)], 15), ([(0.64, 0.4), (0.59, 0.7), (0.61, 1)], 15), ([(0.15, 0.5), (0.19, 0.8), (0.15, 1)], 18), ([(0.85, 0.5), (0.81, 0.8), (0.85, 1)], 18)], 0.74, 3.5)
    for m in (0, 1):
        e = lambda u: 1 - u if m else u
        p.rect(min(e(0.0), e(0.028)), 0, max(e(0.0), e(0.028)), 1, GOLD)
        p.rect(min(e(0.035), e(0.042)), 0, max(e(0.035), e(0.042)), 1, (TRIM, 200))
    gap = lambda a: 1
    # Open in front: from 11 degrees round the back to -11.
    a0, a1 = 11, 349
    s.wrap(1.0, 1.39, lambda a, t: 0.012 + 0.004 * smooth(0.6, 1, t), p, rows=18, cols=57, span=(a0, a1), thick=0.004, lining=s.plain((TRIM, 120)))
    # Bars across the opening.
    for y in (1.30, 1.245, 1.19, 1.135):
        pts = [on_torso(a * D, y + 0.004 * math.cos(a * 0.12), 0.0175) for a in np.linspace(-17, 17, 9)]
        s.part.tube([q[0] for q in pts], 0.0033, gold, trunk, sides=6)
        for a in (-17, 17):
            q, f = on_torso(a * D, y, 0.018)
            s.knob(q, f, 0.0075, gold, trunk)
    sl = sleeves(s, (MAIN, 196), off=0.011, to=0.547, puff=0.006, seed=22)
    # Turned-back cuffs.
    c = s.patch(320, 170, (TRIM, 196))
    c.rect(0, 0, 1, 0.13, GOLD).rect(0, 0.9, 1, 1, GOLD)
    key_pattern(c, 0, 1, 0.3, 0.7, GOLD, 14, 0.007)
    c.shade(lambda u, v: 1.06 - 0.16 * v)
    m = s.part.mark()
    x = np.array([0.492, 0.494, 0.522, 0.557, 0.587, 0.589])
    sleeve(s.part, x, [0.014, 0.034, 0.031, 0.027, 0.024, 0.008], c, cap=False)
    s.part.mirror(m)
    # The long skirts.
    k = s.patch(1240, 520, (MAIN, 198))
    weave(k, 23, 0.035)
    pleats_paint(k, 8, 338, 0.7)
    for u0, u1 in ((0, 0.016), (0.984, 1)):
        k.rect(u0, 0, u1, 1, GOLD)
    for u0, u1 in ((0.021, 0.0255), (0.9745, 0.979)):
        k.rect(u0, 0, u1, 0.93, (TRIM, 200))
    k.rect(0, 0.955, 1, 1, GOLD)
    k.rect(0.021, 0.93, 0.979, 0.942, (TRIM, 200))
    key_pattern(k, 0.03, 0.97, 0.845, 0.905, GOLD, 34, 0.0022)
    for u, m in ((0.03, 1), (0.97, -1)):  # corner work
        k.line([(u, 0.8), (u + m * 0.035, 0.8), (u + m * 0.035, 0.7), (u, 0.7)], 0.003, GOLD)
        k.poly([(u + m * 0.017, 0.62), (u + m * 0.027, 0.655), (u + m * 0.017, 0.69), (u + m * 0.007, 0.655)], GOLD)
    lin = s.patch(420, 260, (TRIM, 168)).shade(lambda u, v: 0.72 + 0.3 * v)
    s.skirt("coat", 1.035, 0.66, k, lin, span=(13, 347), off=0.017, flare=0.17, pleats=8, deep=0.014, rows=24, cols=81, back=0.26, open_out=0.045)
    # A broad sash and a belt over it.
    sash = s.patch(500, 80, (TRIM, 190))
    sash.creases([([(0, 0.3), (0.5, 0.42), (1, 0.3)], 9), ([(0, 0.66), (0.5, 0.56), (1, 0.66)], 9)], 0.66, 3)
    s.belt(1.045, 0.068, 0.006, 0.021, sash)
    b = s.patch(500, 36, LEATHER_DARK)
    b.rect(0, 0, 1, 0.14, GOLD).rect(0, 0.86, 1, 1, GOLD)
    s.belt(1.03, 0.022, 0.005, 0.027, b, tilt=0.006)
    at, f = on_torso(0, 1.032, 0.034)
    s.gem(at, f, 0.012, stone, gold, trunk)
    tail_of_sash(s, sash, -38, 0.33, 0.045)
    # The short cape: two layers, edged.
    mant = s.patch(900, 300, (MAIN, 206))
    weave(mant, 25, 0.03)
    mant.shade(lambda u, v: 1 - 0.16 * smooth(-0.2, -1, np.cos(((u - 0.5) * 328 + 180) * D * 11)) * smooth(0.3, 1, v))
    mant.rect(0, 0.87, 1, 1, GOLD).rect(0, 0.81, 1, 0.835, (TRIM, 200))
    mant.rect(0, 0, 0.018, 1, GOLD).rect(0.982, 0, 1, 1, GOLD)
    key_pattern(mant, 0.03, 0.97, 0.58, 0.76, GOLD, 26, 0.003)
    s.mantle(mant, s.plain((TRIM, 150)), 0.2, span=(-166, 166), dip=lambda a: 1 + 0.25 * np.exp(-(((a % 360 - 180) / 50) ** 2)) + 0.12 * np.exp(-((np.minimum(a % 360, 360 - a % 360) / 40) ** 2)))
    col = s.patch(400, 100, (MAIN, 190)).rect(0, 0, 1, 0.16, GOLD).rect(0, 0, 0.03, 1, GOLD).rect(0.97, 0, 1, 1, GOLD)
    s.collar(col, 1.395, 1.462, 0.069, 0.066, gap=24, flare=0.010, point=0.008, lining=s.plain((TRIM, 180)))
    cravat = s.patch(120, 120, "#f4efe6")
    folds_round(cravat, 9, 5, 0.8, width=9)
    s.collar(cravat, 1.40, 1.445, 0.054, 0.05, gap=0.5, thick=0.003)
    for k2, (w, y) in enumerate(((0.024, 1.372), (0.03, 1.338), (0.022, 1.308))):
        s.part.blob((0, y, 0.083 + 0.008 * k2), (w, 0.024, 0.012), cravat, "chest", n=7)
    at = np.array([0, 1.396, 0.086])
    s.gem(at, unit([[1, 0, 0], [0, 1, -0.25], [0, 0.25, 1]]), 0.014, stone, gold, "chest")
    legs(s, "#e9e2d6", puff=0.012, stripe=GOLD)
    boots(s, LEATHER_DARK, top=0.43, cuff=(MAIN, 176), cuff_drop=0.05, trim=GOLD, straps=((0.15, 0.0),), clasp=gold, wide=0.004)
    gloves(s, "#f0ebe2")


def leather_common(s):
    """A traveller's jerkin over a linen shirt, a belt with a pouch, bracers."""
    iron = s.plain(IRON, "metal")
    shirt(s, LINEN, 0.004, lo=1.0, vee=0.05)
    sleeves(s, LINEN, off=0.012, to=0.587, puff=0.012, seed=31)
    p = s.patch(660, 400, LEATHER)
    weave(p, 32, 0.08)
    wear(p, 33)
    for u in (0.36, 0.64):
        stitches(p, [(u, 0.02), (u + (0.5 - u) * 0.18, 0.45), (u, 0.98)], LEATHER_PALE, 0.0035, 26)
    for u in (0.488, 0.512):
        p.line([(u, 0), (u, 1)], 0.004, LEATHER_DARK)
    for k in range(7):
        v = 0.06 + 0.075 * k
        p.line([(0.482, v), (0.518, v + 0.05)], 0.005, LINEN).line([(0.518, v), (0.482, v + 0.05)], 0.005, LINEN)
    p.rect(0, 0.94, 1, 1, LEATHER_DARK)
    s.wrap(1.0, lambda a: 1.375 - 0.1 * np.exp(-((a / 15) ** 2)), 0.013, p, rows=18, cols=57, thick=0.005)
    k = s.patch(860, 220, LEATHER)
    weave(k, 34, 0.08)
    wear(k, 35)
    for u in np.linspace(0, 1, 7)[1:-1]:
        seam(k, [(u, 0.05), (u, 0.5), (u, 1)], 0.45, 0.004)
        stitches(k, [(u + 0.008, 0.05), (u + 0.008, 0.95)], LEATHER_PALE, 0.0022, 16)
    k.rect(0, 0.9, 1, 1, LEATHER_DARK).rect(0, 0.875, 1, 0.892, (TRIM, 176))
    s.skirt("skirt", 1.03, 0.2, k, s.plain(LEATHER_DARK), span=(12, 348), off=0.014, flare=0.2, deep=0.003, rows=9, cols=57, swing=False, thick=0.005)
    scarf = s.patch(300, 120, (MAIN, 196))
    folds_round(scarf, 36, 7, 0.68, slant=0.25)
    s.collar(scarf, 1.375, 1.425, 0.082, 0.07, gap=1, thick=0.012)
    s.part.blob((0.012, 1.375, 0.078), (0.036, 0.034, 0.02), scarf, "chest", n=9)
    belt = s.patch(500, 48, LEATHER_DARK)
    stitches(belt, [(0, 0.16), (1, 0.16)], LEATHER_PALE, 0.0025, 60)
    s.belt(1.015, 0.036, 0.005, 0.02, belt, tilt=0.008)
    at, f = on_torso(0, 1.015, 0.026)
    s.buckle(at, f, 0.016, 0.018, iron, trunk)
    s.pouch(-62, 0.985, 0.028, (0.034, 0.036, 0.018), s.plain(LEATHER), iron)
    trousers = legs(s, WOOL, puff=0.014)
    b = boots(s, BOOT, top=0.36, cuff=BOOT_CUFF, cuff_drop=0.06, straps=((0.16, 0),), clasp=iron, sole=SOLE, drawn=True)
    drawn_folds(s, trousers, b, 0.36)
    bracer(s, LEATHER, iron, 2, off=0.022)
    bare_hands(s)


def bracer(s, colour, clasp, n, lo=0.462, hi=0.592, off=0.012, trim=None):
    p = s.patch(260, 200, colour)
    weave(p, 38, 0.07)
    p.shade(lambda u, v: 1.05 - 0.15 * v)
    edge = trim or LEATHER_DARK
    p.rect(0, 0, 1, 0.09, edge).rect(0, 0.91, 1, 1, edge)
    m = s.part.mark()
    x = np.linspace(lo, hi, 7)
    sleeve(s.part, np.concatenate([[lo], x, [hi]]), np.concatenate([[off - 0.008], off + 0.004 * np.linspace(1, 0, 7), [off - 0.007]]), p, cap=False)
    strap = s.plain(LEATHER_DARK)
    for k in range(n):
        xk = lo + (hi - lo) * (0.28 + 0.44 * k / max(1, n - 1))
        r = float(arm_radius(np.array(xk))) + off + 0.0045
        b = angles(21)[:-1]
        c = np.array([xk, SHOULDER[1], float(arm_z(np.array(xk)))])
        o = np.stack([b * 0, np.cos(b), np.sin(b)], 1)
        s.band(c + o * r, o, 0.013, 0.003, strap, "leftLowerArm", loop=True)
        q = c + np.array([0, math.cos(0.6), math.sin(0.6)]) * (r + 0.003)
        f = (np.array([0, -math.sin(0.6), math.cos(0.6)]), np.array([1.0, 0, 0]), np.array([0, math.cos(0.6), math.sin(0.6)]))
        s.buckle(q, f, 0.007, 0.0085, clasp, "leftLowerArm", 0.002)
    s.part.mirror(m)


def leather_rare(s):
    """A ranger's long coat: broad lapels, a hood and a short cape, a layered guard on one shoulder, high boots.

    Dark at the feet, light towards the head; three large colours (leather, main, trim), gold where
    it is held together, one accent in the stones.
    """
    gold = s.plain(GOLD, "metal")
    stone = s.plain(STONE, "gem")
    dark, mid, light = "#553625", "#74492e", "#93613a"
    shirt(s, LINEN, 0.004, lo=0.98)
    # A waistcoat over the shirt: laid over to one side, edged, held by toggles.
    v = s.patch(420, 420, (MAIN, 184))
    weave(v, 40)
    v.creases([([(0.2, 0.62), (0.36, 0.74), (0.47, 0.92)], 9), ([(0.8, 0.6), (0.66, 0.73), (0.55, 0.93)], 9), ([(0.14, 0.3), (0.26, 0.4), (0.3, 0.55)], 8)], 0.66, 3)
    v.shade(lambda u, w: 1.06 - 0.2 * w)
    v.rect(0, 0, 1, 0.045, (TRIM, 190))
    v.line([(0.5, 0), (0.5, 1)], 0.085, (TRIM, 190)).line([(0.455, 0), (0.455, 1)], 0.01, GOLD).line([(0.545, 0), (0.545, 1)], 0.01, GOLD)
    s.wrap(0.99, 1.345, 0.0085, v, rows=12, cols=25, span=(-62, 62), thick=0.005, weights=trunk)
    for y in (1.29, 1.235, 1.18, 1.125):
        q, f = on_torso(0, y, 0.0165)
        s.part.blob(q, (0.019, 0.0048, 0.0045), gold, trunk, axes=f, square=(0.8, 0.8), n=5)
        for m in (-1, 1):
            s.knob(q + f[0] * 0.02 * m, f, 0.0062, gold, trunk, 0.7)
    sleeves(s, (MAIN, 190), off=0.012, to=0.56, puff=0.012, seed=41)

    # The coat's body, open in front.
    p = s.patch(700, 400, mid)
    weave(p, 42, 0.04)
    p.shade(lambda u, v: 1.06 - 0.16 * v)
    for u in (0.27, 0.73):  # its seams, sewn twice
        seam(p, [(u, 0.0), (u + (0.5 - u) * 0.25, 0.5), (u, 1)], 0.5, 0.005)
        for d in (-0.012, 0.012):
            stitches(p, [(u + d, 0.0), (u + d + (0.5 - u) * 0.25, 0.5), (u + d, 1)], LEATHER_PALE, 0.002, 26)
    s.wrap(1.0, 1.385, 0.016, p, rows=12, cols=41, span=(26, 334), thick=0.008, lining=s.plain((MAIN, 130)))

    # Its skirts: few deep folds, a thick hem, split in front and behind.
    k = s.patch(1240, 480, mid)
    weave(k, 44, 0.04)
    pleats_paint(k, 7, 312, 0.74)
    k.shade(lambda u, v: 1.02 - 0.24 * v)
    k.rect(0, 0.9, 1, 1, (TRIM, 186)).rect(0, 0, 0.02, 1, (TRIM, 186)).rect(0.98, 0, 1, 1, (TRIM, 186))
    k.rect(0.02, 0.885, 0.98, 0.9, dark).rect(0.02, 0, 0.0245, 0.9, dark).rect(0.9755, 0, 0.98, 0.9, dark)
    stitches(k, [(0.031, 0.02), (0.031, 0.86)], GOLD, 0.0016, 26)
    stitches(k, [(0.969, 0.02), (0.969, 0.86)], GOLD, 0.0016, 26)
    stitches(k, [(0.031, 0.86), (0.5, 0.86), (0.969, 0.86)], GOLD, 0.0016, 90)
    k.rect(0, 0.893, 1, 0.9, GOLD).rect(0, 0.988, 1, 1, GOLD)
    for m in (0, 1):  # gold tendrils climb the front corners
        at = lambda u: u if not m else 1 - u
        scrolls(k, (at(0.062), 0.84), (at(0.05), 0.42), 0.034, 7, flip=bool(m))
    for u in (0.13, 0.87):  # a badge on each side
        k.poly([(u, 0.46), (u + 0.028, 0.60), (u, 0.80), (u - 0.028, 0.60)], (TRIM, 200))
        k.poly([(u, 0.52), (u + 0.016, 0.605), (u, 0.73), (u - 0.016, 0.605)], (MAIN, 190))
        k.dot(u, 0.61, 0.006, GOLD)
    split = lambda a: np.abs((a + 360) % 360 - 180)
    ahead = lambda a: np.minimum((a + 360) % 360, 360 - (a + 360) % 360)
    since = s.part.mark()
    s.skirt("coat", 1.03, 0.6, k, s.patch(300, 200, (MAIN, 150)).shade(lambda u, v: 0.75 + 0.3 * v), span=(24, 336), off=0.018, flare=0.2, pleats=7, deep=0.019, rows=13, cols=71, back=0.3, open_out=0.065, thick=0.008, stiff=3.4, cut=lambda a: 1 - 0.13 * np.exp(-((split(a) / 11) ** 2)) - 0.12 * smooth(66, 24, ahead(a)))
    ease(s, since, 0.4)
    t = s.patch(420, 180, (MAIN, 190))
    weave(t, 46)
    t.rect(0, 0.84, 1, 0.94, (TRIM, 190))
    pleats_paint(t, 8, 130, 0.7)
    s.skirt("tunic", 1.03, 0.25, t, s.plain((MAIN, 100)), span=(-65, 65), off=0.008, flare=0.1, pleats=8, deep=0.009, rows=7, cols=27, swing=False, thick=0.006)

    # Lapels, turned back from the neck to the belt: the pale frame round the chest.
    lap = s.patch(420, 90, (TRIM, 196)).shade(lambda u, v: 1.03 - 0.1 * u)
    lap.rect(0, 0.86, 1, 1, GOLD).rect(0, 0.82, 1, 0.86, LEATHER_DARK)
    scrolls(lap, (0.04, 0.42), (0.78, 0.42), 0.1, 7)
    for m in (1, -1):
        spots = [on_torso(m * a * D, y, 0.021) for a, y in zip(np.linspace(33, 25, 11), np.linspace(1.376, 1.075, 11))]
        t2 = np.linspace(0, 1, 11)
        wide = 0.05 * np.interp(t2, [0, 0.12, 0.3, 1], [0.55, 0.85, 1, 0.22])
        # Drawn upwards on the left, so that both fold outwards.
        order = slice(None) if m < 0 else slice(None, None, -1)
        s.fold_back([q[0] for q in spots][order], [q[1][2] for q in spots][order], wide[order], 0.005, lap, trunk)

    # Belts, a strap across (the cape hides it behind), pouches.
    belt = s.patch(600, 60, LEATHER_DARK)
    belt.rect(0, 0, 1, 0.1, light).rect(0, 0.9, 1, 1, light)
    for u in np.linspace(0, 1, 17)[:-1]:
        belt.dot(u + 0.03, 0.5, 0.008, GOLD)
    s.belt(1.035, 0.054, 0.008, 0.025, belt)
    thin = s.patch(500, 40, light)
    thin.rect(0, 0, 1, 0.1, LEATHER_DARK).rect(0, 0.9, 1, 1, LEATHER_DARK)
    stitches(thin, [(0, 0.25), (1, 0.25)], LEATHER_DARK, 0.002, 50)
    stitches(thin, [(0, 0.75), (1, 0.75)], LEATHER_DARK, 0.002, 50)
    s.belt(0.985, 0.028, 0.006, 0.036, thin, tilt=0.034)
    at, f = on_torso(0, 1.035, 0.035)
    s.buckle(at, f, 0.027, 0.026, gold, trunk, 0.0055)
    s.pouch(-64, 0.965, 0.045, (0.036, 0.04, 0.022), s.plain(mid), gold)
    s.pouch(82, 0.985, 0.045, (0.03, 0.035, 0.02), s.plain(mid), gold)
    s.strap([(-50, 1.375), (-24, 1.29), (8, 1.18), (44, 1.06)], 0.032, 0.007, 0.03, thin)
    at, f = on_torso(-8 * D, 1.236, 0.041)
    s.buckle(at, turn(f[2], -0.62).dot(f.T).T, 0.021, 0.019, gold, trunk, 0.004)
    for a, y in ((14, 1.158), (22, 1.13), (30, 1.102)):  # phials on the strap
        q, f = on_torso(a * D, y + 0.012, 0.045)
        s.part.tube([q - f[1] * 0.024, q + f[1] * 0.014], 0.008, stone, trunk, sides=7, up=f[2])
        s.part.tube([q + f[1] * 0.014, q + f[1] * 0.024], 0.0055, s.plain(LEATHER_PALE), trunk, sides=5, up=f[2])

    # A shirt collar with its points turned down, and a neckcloth tucked into the waistcoat.
    cloth = s.patch(260, 80, LINEN).shade(lambda u, v: 1.04 - 0.2 * v)
    cloth.rect(0, 0, 1, 0.09, GOLD)
    s.collar(cloth, 1.372, 1.446, 0.088, 0.064, gap=13, thick=0.004, flare=0.012, point=0.006)
    nec = s.patch(260, 90, (MAIN, 196))
    folds_round(nec, 53, 9, 0.62, slant=0.3, width=9)
    s.collar(nec, 1.392, 1.428, 0.063, 0.055, gap=0.5, thick=0.006)
    fall = s.patch(160, 200, (MAIN, 196))
    pleats_paint(fall, 5, 200, 0.58)
    fall.rect(0, 0.86, 1, 0.94, (TRIM, 196))
    for i, (y0, long, wide) in enumerate(((1.392, 0.098, 0.047), (1.395, 0.068, 0.038))):
        a, t = np.meshgrid(np.linspace(-1, 1, 15), np.linspace(0, 1, 7))
        w = wide * (0.3 + 0.7 * smooth(0, 0.8, t))
        z = 0.072 + 0.007 * i + 0.022 * smooth(0, 0.5, t) + 0.005 * np.cos(a * 2.5 * math.pi) * smooth(0, 0.5, t) - 0.03 * (a * w / 0.05) ** 2
        y = y0 - long * t * (1 - 0.14 * np.abs(a)) - 0.004 * np.cos(a * 2.5 * math.pi) * t
        s.part.sheet(np.stack([a * w, y, z], -1), 0.004, fall, "chest", away=(0, 1.33, -0.1))
    s.gem((0, 1.388, 0.088), unit([[1, 0, 0], [0, 1, -0.2], [0, 0.2, 1]]), 0.013, stone, gold, "chest", 1.0)

    # The hood, and a short cape under it: from above and behind, the largest shape of all.
    hoodc = s.patch(400, 200, (MAIN, 198))
    folds_round(hoodc, 47, 6, 0.7, slant=0.22)
    s.hood(hoodc, s.plain((MAIN, 100)), 1.2, 132)
    c = s.patch(620, 420, (MAIN, 200))
    c.shade(lambda u, v: (1 - 0.26 * smooth(0.05, 0.5, v) * smooth(-0.2, -1, -np.cos((u * 2 - 1) * 3.5 * math.pi))) * (1.05 - 0.18 * v))
    c.rect(0, 0.88, 1, 0.95, (TRIM, 190)).rect(0, 0, 0.03, 1, (TRIM, 176)).rect(0.97, 0, 1, 1, (TRIM, 176))
    c.rect(0, 0.872, 1, 0.882, GOLD).rect(0, 0.948, 1, 0.958, GOLD)
    scrolls(c, (0.06, 0.8), (0.42, 0.8), 0.062, 6)
    scrolls(c, (0.94, 0.8), (0.58, 0.8), 0.062, 6, flip=True)
    c.poly([(0.5, 0.42), (0.565, 0.56), (0.5, 0.78), (0.435, 0.56)], (TRIM, 200)).poly([(0.5, 0.48), (0.538, 0.565), (0.5, 0.70), (0.462, 0.565)], (MAIN, 180))
    s.cape("cape", 0.5, c, s.patch(200, 200, (MAIN, 120)).shade(lambda u, v: 0.75 + 0.3 * v), top=1.374, wide=0.135, low=0.235, cols=29, rows=12, deep=0.018, stand=0.052, stiff=3.4)
    for m in (-1, 1):  # what holds it
        s.gem((0.083 * m, 1.352, 0.106), unit([[1, 0, -0.4 * m], [0, 1, 0], [0.4 * m, 0.1, 1]]), 0.014, stone, gold, "chest", 1.0)

    # The shoulder guard: three plates of boiled leather with metal edges, on the left arm only.
    for i, (inner, deg, r) in enumerate(((64, 104, 0.088), (42, 82, 0.094), (0, 60, 0.1))):
        g = s.patch(420, 90, light)
        g.shade(lambda u, v: 1.1 - 0.34 * v)
        scrolls(g, (0.02, 0.5), (0.98, 0.5), 0.1, 13)
        q = s.dome((r, r, r * 1.05), deg, g, 0.006, inner=inner, lip=0.05, ridge=0.05, centre=(0.0, -0.01, 0), rows=5)
        s.rim(s.hang(q[-1]), 0.0036, gold, "leftUpperArm", up=(1, 0.4, 0))
    q = s.hang(np.array([[0.1 * 0.82 + 0.004, 0.1 * 0.57 - 0.01, 0]]))[0]
    s.gem(q, unit([[0, 0, 1], [-0.82, -0.57, 0], [-0.57, 0.82, 0]]), 0.02, stone, gold, "leftUpperArm", 1.0)

    # Forearms: flared cuffs of the coat's leather, plated outside.
    bracer(s, mid, gold, 2, lo=0.43, hi=0.592, off=0.02, trim=(TRIM, 190))
    gloves(s, LEATHER_DARK)
    legs(s, "#6f6268", puff=0.01)
    boots(s, "#412a20", top=0.5, cuff=light, cuff_drop=0.085, straps=((0.15, 0),), clasp=gold, wide=0.012, seed=49)

    def shin():
        g = s.patch(220, 260, mid)
        g.shade(lambda u, v: 1.1 - 0.25 * v)
        for d in (0.18, 0.3):
            g.line([(0.5 - d, 0.05), (0.5, 0.3 + d), (0.5 + d, 0.05)], 0.02, dark)
        return g

    greaves(s, shin, gold, top=0.43, knee=False, off=0.017, ridge=0.012)
    # Straps round the right thigh, with a knife.
    m = s.part.mark()
    for y in (0.72, 0.68):
        s.leg_belt(y, 0.018, 0.005, 0.012, s.plain(LEATHER_DARK))
    q, f = on_leg(95 * D, 0.69, 0.022)
    s.part.blob(q, (0.016, 0.06, 0.01), s.plain(light), leg, axes=f, square=(0.6, 0.6), n=6)
    s.part.tube([q + f[1] * 0.05, q + f[1] * 0.11], 0.0095, s.plain(LEATHER_DARK), leg, sides=7, up=f[2])
    s.knob(q + f[1] * 0.113, f, 0.013, gold, leg, 1.0)
    chunks = s.part.chunks[m:]
    s.part.mirror(m)
    del s.part.chunks[m : m + len(chunks)]


def plate_front(s, p, lo, off, ridge, neck=0.075, thick=0.006, side=1.33):
    hi = lambda a: 1.385 - neck * np.exp(-((a / 26) ** 2)) - (1.385 - side) * np.exp(-(((np.abs(a) - 90) / 34) ** 2)) - 0.025 * np.exp(-(((180 - np.abs(a)) / 40) ** 2))
    bulge = lambda a, t: off + 0.009 * np.exp(-((a / 70) ** 2)) * np.sin(np.clip(t * 1.15, 0, 1) * math.pi) + ridge * np.exp(-((a / 5.0) ** 2)) * np.sin(np.clip(t, 0, 1) * math.pi) ** 0.6
    g = s.wrap(lo, hi, bulge, p, rows=20, cols=81, thick=thick, lining=s.plain("#3f454e"))
    return g


def pauldrons(s, make, layers, gold=None, ridge=0.0, thick=0.005, grow=1.0, r_rim=0.0034):
    m, bone = s.part.mark(), s.follower(45)
    for i, (inner, deg, r) in enumerate(layers):
        r = r * grow
        q = s.dome((r, r, r * 1.06), deg, make(i), thick, inner=inner, ridge=ridge, lip=0.05, centre=(0.002, -0.008, 0), weights=bone)
        if gold:
            s.rim(s.hang(q[-1]), r_rim, gold, bone, up=(1, 0.4, 0))
    s.part.mirror(m)


def greaves(s, make, gold, top=0.455, knee=True, off=0.016, ridge=0.006):
    m = s.part.mark()
    a = np.linspace(-118, 118, 27)
    y = np.linspace(top, 0.135, 14)
    aa, yy = np.meshgrid(a, y)
    o = off + ridge * np.exp(-((aa / 9) ** 2)) + 0.004 * smooth(0.2, 0.135, yy)
    s.part.sheet(boot_point(aa * D, yy, o), 0.004, make(), leg, away=np.stack([leg_x(y), y, y * 0], 1), lining_patch=s.plain("#3f454e"))
    if gold:
        for h in (top, 0.135):
            s.part.tube(boot_point(a * D, np.full(27, h), off + 0.001 + (0.004 if h < 0.2 else 0)), 0.0032, gold, leg, sides=6, up=(0, 1, 0))
    if knee:
        k = make()
        c = np.array([KNEE[0], KNEE[1] + 0.004, KNEE[2]])
        w = lambda q: {"leftUpperLeg": np.full(len(q), 0.5), "leftLowerLeg": np.full(len(q), 0.5)}
        s.dome((0.066, 0.064, 0.078), 74, k, 0.004, pole=(0, 0, 1), centre=(0, 0, 0), weights=w, ridge=0.05, frame=lambda q: np.asarray(q) + c)
        if gold:
            s.gem(c + [0, 0, 0.083], np.eye(3), 0.009, gold, gold, w, 1.2)
            b = np.linspace(0, TAU, 21)
            s.rim(np.stack([c[0] + 0.066 * np.sin(74 * D) * np.cos(b), c[1] + 0.064 * np.sin(74 * D) * np.sin(b), c[2] + np.full(21, 0.078 * math.cos(74 * D))], 1), 0.003, gold, w, up=(0, 0, 1))
    s.part.mirror(m)


def tassets(s, make, gold, spans, top=1.0, long=0.17, off=0.026, layers=3):
    for lo, hi in spans:
        a = np.linspace(lo, hi, 15)
        side = "leftUpperLeg" if lo + hi > 0 else "rightUpperLeg"
        for k in range(layers):
            t0, t1 = k / layers, (k + 1.25) / layers
            y = top - long * np.linspace(t0, min(t1, 1.08), 5)
            aa, yy = np.meshgrid(a, y)
            u = (aa - lo) / (hi - lo) * 2 - 1
            low = yy - 0.012 * (1 - u**2) * np.linspace(0, 1, 5)[:, None]
            o = off + 0.006 * k + 0.004 * np.linspace(0, 1, 5)[:, None] + 0.075 * np.maximum(top - yy, 0)
            half = torso(aa * D, np.maximum(low, 0.93), o)
            half[..., 1] = low
            share = 0.25 + 0.2 * k
            w = lambda q, share=share: {"hips": np.full(len(q), 1 - share), side: np.full(len(q), share)}
            s.part.sheet(half, 0.004, make(k), w, away=(0, 0.92, 0), lining_patch=s.plain("#3f454e"))
            if gold:
                s.part.tube(half[-1], 0.003, gold, w, sides=6, up=(0, 1, 0))


def plate_common(s):
    """A soldier's breastplate over a quilted coat, plain iron on the shoulders and shins."""
    iron = s.plain(IRON, "metal")
    q = s.patch(560, 330, (MAIN, 176))
    weave(q, 51)
    for u in np.linspace(0, 1, 23):
        seam(q, [(u, 0), (u, 1)], 0.55, 0.006)
    s.wrap(0.98, 1.4, 0.008, q, rows=16, cols=49)
    sleeves(s, (MAIN, 180), off=0.014, to=0.587, puff=0.008, seed=52)
    s.collar(s.patch(300, 70, (MAIN, 184)), 1.38, 1.432, 0.072, 0.064, gap=2, thick=0.01)
    k = s.patch(860, 240, (MAIN, 180))
    weave(k, 53)
    pleats_paint(k, 12, 360, 0.66)
    k.rect(0, 0.86, 1, 0.91, (TRIM, 170)).rect(0, 0.91, 1, 1, (MAIN, 104))
    s.skirt("skirt", 1.02, 0.27, k, s.plain((MAIN, 100)), off=0.02, flare=0.19, pleats=12, deep=0.008, rows=11, swing=False)
    p = s.patch(760, 330, IRON)
    metal(p, 1.0)
    rng = np.random.default_rng(54)
    for _ in range(14):
        u, v = rng.uniform(0.3, 0.7), rng.uniform(0.15, 0.9)
        p.line([(u, v), (u + rng.uniform(-0.03, 0.03), v + rng.uniform(-0.04, 0.04))], 0.0022, "#4a535e")
    p.rect(0, 0, 1, 0.045, "#525c68").rect(0, 0.93, 1, 1, "#525c68")
    for u in np.linspace(0.02, 0.98, 25):
        p.dot(u, 0.965, 0.0045, "#8d99a3")
    plate_front(s, p, 1.075, 0.018, 0.004)

    def cap(i):
        g = s.patch(420, 90, IRON)
        metal(g)
        return g.rect(0, 0.86, 1, 1, "#525c68")

    pauldrons(s, cap, ((0, 62, 0.086), (50, 84, 0.089)))
    belt = s.patch(500, 48, LEATHER_DARK)
    stitches(belt, [(0, 0.2), (1, 0.2)], LEATHER_PALE, 0.0025, 60)
    s.belt(1.035, 0.04, 0.006, 0.024, belt)
    at, f = on_torso(0, 1.035, 0.031)
    s.buckle(at, f, 0.018, 0.02, iron, trunk)
    s.pouch(-64, 0.99, 0.034, (0.032, 0.034, 0.018), s.plain(LEATHER), iron)
    for m in (1, -1):  # shoulder straps of the breastplate
        s.strap([(34 * m, 1.352), (52 * m, 1.378), (90 * m, 1.388), (130 * m, 1.372)], 0.03, 0.005, 0.02, s.plain(LEATHER_DARK), n=12)
    trousers = legs(s, WOOL, puff=0.024)
    drawn_folds(s, trousers, boots(s, BOOT, top=0.34, straps=((0.2, 0), (0.29, 0)), sole=SOLE), 0.34)

    def shin():
        g = s.patch(220, 240, IRON)
        metal(g)
        return g.rect(0, 0, 1, 0.05, "#525c68").rect(0, 0.95, 1, 1, "#525c68")

    greaves(s, shin, None, top=0.42, knee=False, ridge=0.004)
    bracer(s, IRON, iron, 2, off=0.023, trim="#525c68")
    gloves(s, LEATHER)


def plate_rare(s):
    """A champion's harness: polished steel edged with gold, layered shoulders, a cape."""
    gold = s.plain(GOLD, "metal")
    stone = s.plain((TRIM, 210), "gem")
    deep = "#3c4250"
    shirt(s, "#3a3b46", 0.004, lo=0.98)
    mail = sleeves(s, "#4a4d5a", off=0.009, to=0.606, seed=61)
    # Cloth under the plates, split in front.
    k = s.patch(960, 380, (MAIN, 196))
    weave(k, 62)
    pleats_paint(k, 9, 320, 0.68)
    k.rect(0, 0.9, 1, 1, GOLD).rect(0, 0, 0.018, 1, GOLD).rect(0.982, 0, 1, 1, GOLD)
    k.rect(0.024, 0.865, 0.976, 0.878, (TRIM, 200))
    s.skirt("skirt", 1.02, 0.46, k, s.plain((TRIM, 140)), span=(20, 340), off=0.014, flare=0.17, pleats=9, deep=0.012, rows=18, cols=71, back=0.22, open_out=0.03)
    # The breastplate, with a crest in relief paint.
    p = s.patch(860, 380, STEEL)
    metal(p, 1.02)
    p.rect(0, 0, 1, 0.05, GOLD).rect(0, 0.94, 1, 1, GOLD)
    for m in (-1, 1):
        x = lambda d: 0.5 + m * d
        p.line([(x(0.012), 0.08), (x(0.07), 0.16), (x(0.12), 0.34), (x(0.09), 0.55), (x(0.02), 0.78)], 0.0045, GOLD)
        p.line([(x(0.03), 0.3), (x(0.065), 0.36), (x(0.05), 0.5), (x(0.012), 0.6)], 0.0035, GOLD)
        seam(p, [(x(0.15), 0.05), (x(0.17), 0.4), (x(0.12), 0.94)], 0.5, 0.004)
        p.line([(x(0.175), 0.1), (x(0.19), 0.4), (x(0.14), 0.92)], 0.003, GOLD)
    plate_front(s, p, 1.11, 0.02, 0.007, neck=0.06)
    at, f = on_torso(0, 1.262, 0.046)
    s.gem(at, f, 0.018, stone, gold, trunk)
    # Hoops at the waist.
    for i, (y0, y1, o) in enumerate(((1.125, 1.075, 0.022), (1.088, 1.04, 0.020), (1.052, 1.0, 0.023))):
        g = s.patch(620, 70, STEEL)
        metal(g, 0.96)
        g.rect(0, 0.8, 1, 1, GOLD)
        s.wrap(y1, y0, lambda a, t, o=o: o + 0.004 * t + 0.004 * np.exp(-((a / 6) ** 2)), g, rows=5, cols=57, thick=0.004)
    belt = s.patch(500, 50, LEATHER_DARK).rect(0, 0, 1, 0.16, GOLD).rect(0, 0.84, 1, 1, GOLD)
    s.belt(1.0, 0.034, 0.006, 0.03, belt)
    at, f = on_torso(0, 1.0, 0.037)
    s.gem(at, f, 0.015, stone, gold, trunk, 1.0)

    def hip(k2):
        g = s.patch(260, 110, STEEL)
        metal(g, 1.0)
        g.line([(0.5, 0.05), (0.5, 0.8)], 0.018, GOLD)
        return g

    tassets(s, hip, gold, ((22, 82), (-82, -22)), top=0.992, long=0.2, off=0.032)

    def cap(i):
        g = s.patch(520, 110, STEEL)
        metal(g, 1.03)
        if i == 0:
            for b in np.linspace(0, 1, 9)[:-1]:
                g.line([(b + 0.03, 0.3), (b + 0.0625, 0.78), (b + 0.095, 0.3)], 0.006, GOLD)
        return g

    pauldrons(s, cap, ((70, 116, 0.098), (52, 92, 0.103), (0, 66, 0.108)), gold, ridge=0.06)
    # A standing guard on the inner edge of each shoulder.
    neck = s.patch(420, 110, STEEL)
    metal(neck, 1.0).rect(0, 0, 1, 0.14, GOLD)
    s.collar(neck, 1.372, 1.445, 0.092, 0.074, gap=4, thick=0.005, flare=0.012, weights="chest", lining=s.plain((TRIM, 140)))
    # Arms and hands.
    def tube_plate(lo, hi, o0, o1, w, h=170, band=0.12):
        g = s.patch(300, h, STEEL)
        metal(g, 1.02)
        g.rect(0, 0, 1, band, GOLD).rect(0, 1 - band, 1, 1, GOLD)
        x = np.linspace(lo, hi, 6)
        sleeve(s.part, np.concatenate([[lo], x, [hi]]), np.concatenate([[o0 - 0.01], np.linspace(o0, o1, 6), [o1 - 0.008]]), g, cap=False, weights=w)

    m = s.part.mark()
    tube_plate(0.272, 0.352, 0.016, 0.014, "leftUpperArm", 110)
    tube_plate(0.432, 0.597, 0.030, 0.013, "leftLowerArm")
    e = np.array(ELBOW)
    both = lambda q: {"leftUpperArm": np.full(len(q), 0.5), "leftLowerArm": np.full(len(q), 0.5)}
    el = s.patch(300, 100, STEEL)
    metal(el, 1.05)
    ee = s.dome((0.056, 0.056, 0.06), 78, el, 0.004, pole=(0, 0.75, -0.66), weights=both, ridge=0.06, frame=lambda q: np.asarray(q) + e)
    s.rim(ee[-1] + e, 0.003, gold, both, up=(0, 0.75, -0.66))
    back = s.patch(200, 160, STEEL)
    metal(back, 1.0, 3)
    b = np.linspace(-1.15, 1.15, 13)
    x = np.linspace(WRIST[0] - 0.006, WRIST[0] + PALM + 0.004, 8)
    bb, xx = np.meshgrid(b, x)
    wide = np.interp(x, [WRIST[0], WRIST[0] + 0.05, WRIST[0] + PALM], [0.034, 0.046, 0.043])[:, None]
    g = np.stack([xx, WRIST[1] + 0.024 * np.cos(bb) ** 0.7 + 0.002, WRIST[2] + wide * np.sin(bb)], -1)
    s.part.sheet(g, 0.003, back, "leftHand", away=(WRIST[0] + 0.04, WRIST[1] - 0.03, WRIST[2]))
    s.part.tube(g[-1], 0.0028, gold, "leftHand", sides=6, up=(1, 0, 0))
    s.part.mirror(m)
    gloves(s, "#33343d")
    # Legs.
    legs(s, "#3c3d48", puff=0.004)
    m = s.part.mark()
    cu = s.patch(260, 200, STEEL)
    metal(cu, 1.0).rect(0, 0, 1, 0.08, GOLD).rect(0, 0.92, 1, 1, GOLD).line([(0.5, 0.08), (0.5, 0.92)], 0.016, GOLD)
    a = np.linspace(-105, 125, 23)
    y = np.linspace(0.76, 0.565, 9)
    aa, yy = np.meshgrid(a, y)
    s.part.sheet(leg_point(aa * D, yy, 0.015 + 0.005 * np.exp(-((aa / 9) ** 2))), 0.004, cu, "leftUpperLeg", away=np.stack([leg_x(y), y, y * 0], 1), lining_patch=s.plain("#3f454e"))
    s.part.mirror(m)
    b = boots(s, STEEL, top=0.3, off=0.009, sole=deep)
    metal(b, 1.0)
    for v in (0.62, 0.69, 0.76, 0.83):
        b.line([(0.2, v), (0.5, v + 0.02), (0.8, v)], 0.008, GOLD)

    def shin():
        g = s.patch(260, 300, STEEL)
        metal(g, 1.02)
        g.line([(0.5, 0.0), (0.5, 1)], 0.02, GOLD)
        for d in (0.12, 0.2):
            g.line([(0.5 - d, 0.05), (0.5, 0.32 + d), (0.5 + d, 0.05)], 0.012, GOLD)
        return g

    greaves(s, shin, gold)
    c = s.patch(620, 560, (MAIN, 196))
    weave(c, 66, 0.035)
    c.shade(lambda u, v: 1 - 0.26 * smooth(0.05, 0.5, v) * smooth(-0.2, -1, -np.cos((u * 2 - 1) * 3.5 * math.pi)))
    c.rect(0, 0.95, 1, 1, GOLD).rect(0, 0, 0.025, 1, GOLD).rect(0.975, 0, 1, 1, GOLD)
    c.rect(0.035, 0.925, 0.965, 0.935, (TRIM, 200))
    key_pattern(c, 0.04, 0.96, 0.85, 0.91, GOLD, 18, 0.004)
    c.poly([(0.5, 0.36), (0.58, 0.48), (0.5, 0.66), (0.42, 0.48)], GOLD).poly([(0.5, 0.40), (0.555, 0.485), (0.5, 0.615), (0.445, 0.485)], (MAIN, 196))
    c.poly([(0.5, 0.44), (0.53, 0.49), (0.5, 0.565), (0.47, 0.49)], GOLD)
    s.cape("cape", 1.06, c, s.patch(200, 200, (TRIM, 160)).shade(lambda u, v: 0.75 + 0.3 * v))
    for m2 in (-1, 1):
        s.gem((0.098 * m2, 1.352, 0.086), unit([[1, 0, -0.4 * m2], [0, 1, 0], [0.4 * m2, 0.1, 1]]), 0.012, stone, gold, "chest", 1.0)


OUTFITS = {
    "plain": plain_clothes,
    "cloth:common": cloth_common,
    "cloth:rare": cloth_rare,
    "leather:common": leather_common,
    "leather:rare": leather_rare,
    "plate:common": plate_common,
    "plate:rare": plate_rare,
}
FOLK = ("town:shirt", "town:apron", "town:skirt", "town:housework")  # folk.py
NAMES = [f"outfit:{n}" for n in (*OUTFITS, *FOLK)]


def make(name):
    from pack import Entry

    s = Suit(name)
    name_ = name.removeprefix("outfit:")
    if name_ in FOLK:
        import folk

        folk.OUTFITS[name_](s)
    else:
        OUTFITS[name_](s)
    return Entry(name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


def behind(part):
    """How far back what is worn reaches, by `x` and `y`: a function that finds its hindmost surface there (0 where there is none)."""
    t = np.concatenate([c[0][c[3]] for c in part.chunks])
    a, b, c = t[:, 0], t[:, 1], t[:, 2]
    d = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
    d = np.where(np.abs(d) < 1e-12, np.inf, d)

    def at(x, y):
        k = ((b[:, 1] - c[:, 1]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (y - c[:, 1])) / d
        m = ((c[:, 1] - a[:, 1]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (y - c[:, 1])) / d
        hit = (k >= 0) & (m >= 0) & (k + m <= 1) & np.isfinite(d)
        z = k * a[:, 2] + m * b[:, 2] + (1 - k - m) * c[:, 2]
        return float(min(z[hit], default=0.0))

    return at


def guige(s, hide, dark, metal, thread, top=(-0.098, 1.40), low=(0.165, 1.135), width=0.030, buckle=0.42):
    """
    What carries a shield on the back: a strap over the right shoulder and under the left arm, drawn tight over everything worn
    so far. In front it has its buckle, behind two rings that the shield hooks into. Call it before what lies over it.
    """
    a, b = np.array(top), np.array(low)
    d = unit(b - a)
    n = np.array([-d[1], d[0]])
    long = np.linalg.norm(b - a)
    t = np.concatenate([c[0][c[3]] for c in s.part.chunks])
    # Not the arms, which are held out to the sides while the clothes are made.
    t = t[~((np.abs(t[:, :, 0]) > 0.172) & (t[:, :, 1] > 1.235)).any(1)]
    spots = []
    for off in (-0.4 * width, 0.0, 0.4 * width):
        side = (t[:, :, :2] - a) @ n - off
        for i, j in ((0, 1), (1, 2), (2, 0)):
            hit = side[:, i] * side[:, j] < 0
            k = (side[hit, i] / (side[hit, i] - side[hit, j]))[:, None]
            q = t[hit, i] + (t[hit, j] - t[hit, i]) * k
            spots.append(np.stack([(q[:, :2] - a) @ d, q[:, 2]], 1))
    q = np.concatenate(spots)
    q = q[(q[:, 0] > -0.05) & (q[:, 0] < long + 0.09)]
    # Tight, it touches only what stands out furthest: the hull of the section.
    q = q[np.lexsort((q[:, 1], q[:, 0]))]
    turn = lambda o, x, y: (x[0] - o[0]) * (y[1] - o[1]) - (x[1] - o[1]) * (y[0] - o[0])
    half = []
    for pts in (q, q[::-1]):
        h = []
        for p in pts:
            while len(h) > 1 and turn(h[-2], h[-1], p) <= 0:
                h.pop()
            h.append(p)
        half += h[:-1]
    ring = np.array([*half, half[0]])
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
    count = 72
    at = np.linspace(0, far[-1], count, endpoint=False)
    ring = np.stack([np.interp(at, far, ring[:, k]) for k in (0, 1)], 1)
    for _ in range(4):  # leather makes no corners
        ring = ring * 0.5 + 0.25 * (np.roll(ring, 1, 0) + np.roll(ring, -1, 0))
    way = unit(np.roll(ring, -1, 0) - np.roll(ring, 1, 0))
    out2 = np.stack([way[:, 1], -way[:, 0]], 1)
    out2 *= np.sign(np.sum(out2 * (ring - ring.mean(0)), 1))[:, None]
    ring = ring + out2 * 0.0035
    solid = lambda v: np.column_stack([v[:, :1] * d, v[:, 1]])
    points, outs = solid(ring) + [*a, 0], solid(out2)
    p = s.patch(1500, 60, hide)
    p.shade(lambda u, v: 1.05 - 0.12 * np.abs(v - 0.5))
    pen(p, [[(0.0, e), (0.5, e), (1.0, e)] for e in (0.07, 0.93)], 4, (0.62,) * 3)
    for e in (0.19, 0.81):
        stitches(p, [(0.0, e), (0.5, e), (1.0, e)], thread, 0.0022, 110)
    s.band(points, outs, width, 0.0048, p, trunk, loop=True, whole=True)

    def spot(share, front):
        some = [i for i in range(count) if (ring[i, 1] > ring[:, 1].mean()) == front]
        i = min(some, key=lambda k: abs(ring[k, 0] - share * long))
        along, out = np.array([*d, 0.0]), outs[i]
        along = unit(along - out * (along @ out))
        return points[i], np.array([np.cross(along, out), along, out])

    c, f = spot(buckle, True)
    s.buckle(c + f[2] * 0.004, f, width * 0.62, 0.021, metal, trunk, 0.0030)
    # The end goes through a keeper below it.
    c, f = spot(buckle + 0.17, True)
    h = width / 2 + 0.002
    s.band([c + f[0] * x + f[2] * z for x, z in ((-h, 0.001), (-h * 0.9, 0.0062), (0, 0.0068), (h * 0.9, 0.0062), (h, 0.001))], [f[2]] * 5, 0.011, 0.0028, s.plain(dark), trunk)
    for share in (0.24, 0.74):
        c, f = spot(share, False)
        s.band([c + f[0] * x + f[2] * z for x, z in ((-h, 0.001), (-h * 0.9, 0.0062), (0, 0.0068), (h * 0.9, 0.0062), (h, 0.001))], [f[2]] * 5, 0.020, 0.0028, s.plain(dark), trunk)
        turn_ = np.linspace(0, 2 * math.pi, 13)[:-1]
        s.part.tube([c + f[2] * 0.0105 + f[0] * 0.0125 * math.cos(b_) + f[1] * (0.0125 * math.sin(b_) + 0.012) for b_ in turn_], 0.0026, metal, trunk, sides=5, up=f[2], loop=True)


def sling(s, half, hide, dark, metal, thread, top=1.42, grip=(0.055, 1.165), foot=(0.165, 0.985), slit=True, bend=0.42, way=None, rim=1.372):
    """
    What carries a bow: a strap from under the collar, down the back over everything worn, through a stitched slit (or, without `slit`, open) to the belt,
    with two loops about the grip. The bow (each end `half` from its grip) lies on the back, flat against it; the bones `bow` and
    `bowfoot` say where its grip is and where it points. `bend`: 0 for a staff, which the strap
    then crosses, or it would hide it; `way`: places (x, y) the strap of a staff goes through instead, by its grip;
    `rim`: how high the collar begins that it goes in under. Call it last.
    """
    z = behind(s.part)
    grip, foot = np.array(grip), np.array(foot)
    d = unit(foot - grip)
    side = np.array([-d[1], d[0]])  # to his left and up; the string is on the other side
    # The wood must clear the cloth all along: find the level it can lie on.
    wood = [grip + d * u * half - side * bend * half * u * u + side * w for u in np.linspace(-0.95, 0.95, 25) for w in (-0.02, 0.0, 0.02)]
    seen = np.array([(q[1] - grip[1], z(*q)) for q in wood])
    seen = seen[seen[:, 1] < -0.02]
    slope = min(np.linspace(-0.05, 0.40, 46), key=lambda k: sum((seen[:, 1] - k * seen[:, 0]) - min(seen[:, 1] - k * seen[:, 0])))
    level = lambda y: float(min(seen[:, 1] - slope * seen[:, 0])) - 0.021 + slope * (y - grip[1])
    at = lambda q: (float(q[0]), float(q[1]), level(q[1]))
    s.bones["bow"] = ("chest", at(grip))
    s.bones["bowfoot"] = ("chest", at(foot))
    # The strap is taut: over a hollow it goes straight.
    staff = bend == 0
    rod, beside, end_ = d, side, np.linalg.norm(foot - grip)
    if staff:
        d, end_ = unit(np.array([-0.20, -1.0])), 0.205
        side = np.array([-d[1], d[0]])
    u = np.linspace((top - grip[1]) / d[1], end_, 60)
    line = grip + d * u[:, None]
    beside_ = np.repeat(side[None], len(line), 0)
    if way is not None:
        line = spline(np.array(way, float), 60)
        u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
        u = u - u[np.linalg.norm(line - grip, axis=1).argmin()]
        run = unit(np.gradient(line, axis=0))
        beside_, d = np.stack([-run[:, 1], run[:, 0]], 1), run[-1]
        side = beside_[-1]
    low = np.array([min(z(*(q + e * w)) for w in (-0.017, 0, 0.017)) for q, e in zip(line, beside_)])
    if way is not None:  # in under the rim of a collar, not over it
        in_ = line[:, 1] > rim
        low[in_] = low[~in_][0] + (line[in_, 1] - rim) * 1.7
    hull = []
    for p in zip(u, low):
        while len(hull) > 1 and (hull[-1][1] - hull[-2][1]) * (p[0] - hull[-2][0]) >= (p[1] - hull[-2][1]) * (hull[-1][0] - hull[-2][0]):
            hull.pop()
        hull.append(p)
    deep = np.interp(u, *np.array(hull).T) - 0.005
    deep[0] += 0.022  # in under the collar
    path = np.column_stack([line, deep])[::2]
    path = np.vstack([path, path[-1] + [0, -0.006, 0.020]])
    across = np.column_stack([beside_, 0 * u])[::2]
    across = np.vstack([across, across[-1]])[:, None]
    p = s.patch(90, 640, hide)
    p.shade(lambda a, v: 1.05 - 0.10 * np.abs(a - 0.5))
    pen(p, [[(e, 0.02), (e, 0.98)] for e in (0.13, 0.87)], 4, (0.62,) * 3)
    s.part.sheet(path[:, None] + across * np.linspace(-1, 1, 5)[None, :, None] * 0.0175 + np.array([0, 0, -0.0022]) * (1 - np.linspace(-1, 1, 5) ** 2)[None, :, None], 0.0045, p, "chest", away=path + [0, 0, 1.0], lining_patch=s.plain(dark))
    if staff:
        loops, r, wide, reach, rivet, lies_on = (0.0,), 0.0315, 0.017, 0.017, 0.0048, lambda q, k: float(np.interp(k, u, deep)) - 0.002
    else:
        # The holder: leather sewn to the strap, as thick as the gap between back and bow, and wider than the wood, or the bow would hide it.
        # It turns with the bow when somebody sits down (`bowrest`, scene/figure.ts).
        s.bones["bowrest"] = ("chest", at(grip))
        loops, r, wide, reach, rivet = (-0.112, 0.112), 0.0255, 0.0125, 0.034, 0.0066
        lies_on = lambda q, k: at(q)[2] + 0.0125
        k, w = np.meshgrid(np.linspace(-0.158, 0.158, 17), np.linspace(-1, 1, 9), indexing="ij")
        half_ = 0.046 * (1 - 0.45 * np.clip((np.abs(k) - 0.115) / 0.043, 0, 1) ** 2)
        mid = grip + rod * k[..., None] - beside * (bend * k * k / half)[..., None] + beside * (w * half_)[..., None]
        g = np.array([[(*q, lies_on(q, 0) + 0.004 * abs(w_) ** 3) for q, w_ in zip(row, ws)] for row, ws in zip(mid, w)])
        gap = np.array([[max(0.006, min(z(*q), 0.0) - p_[2] + 0.004) for q, p_ in zip(row, ps)] for row, ps in zip(mid, g)])
        gap = np.minimum(np.median(gap, axis=1)[:, None], np.maximum(gap, 0.006)).clip(0.006, 0.026)
        p = s.patch(150, 460, hide)
        p.shade(lambda a, v: 1.04 - 0.10 * np.abs(a - 0.5))
        edge = [(0.10, 0.07), (0.07, 0.5), (0.10, 0.93), (0.90, 0.93), (0.93, 0.5), (0.90, 0.07), (0.10, 0.07)]
        stitches(p, edge, thread, 0.022, 54)
        s.part.sheet(g, gap[..., None], p, "bowrest", away=mid[:, 4] @ np.eye(2, 3) + [0, 0, 1.0], lining_patch=s.plain(dark))
    # Loops round the wood on either side of the grip, each held by its rivets.
    for k in loops:
        q = grip + rod * k
        c = np.array(at(q - beside * bend * k * k / half))
        mid_ = q - beside * bend * k * k / half
        back = lies_on(mid_, k)
        a = np.linspace(-0.25 * math.pi, 1.25 * math.pi, 11)
        over = np.array([beside[0], beside[1], 0.0])
        ring = np.array([c + over * r * np.cos(b) + np.array([0, 0, 0.001 - r]) * np.sin(b) for b in a])
        if staff:
            mid_ = q
        ring = np.vstack([[*(mid_ + beside * reach), back - 0.001], ring, [*(mid_ - beside * reach), back - 0.001]])
        long = np.array([rod[0], rod[1], 0.0])
        g = ring[:, None] + long * np.array([-1, 0, 1])[None, :, None] * wide
        s.part.sheet(g, 0.003, s.plain(hide if staff else dark), "chest" if staff else "bowrest", away=np.vstack([c] * len(ring)))
        if staff:
            s.part.blob([*(q + beside * (r - 0.0075) + rod * 0.014), back - 0.002], (0.0048, 0.0048, 0.003), metal, "chest", n=5)
        else:
            for m in (-1, 1):
                s.part.blob([*(mid_ + m * beside * 0.0305), back - 0.0040], (rivet, rivet, 0.0036), metal, "bowrest", n=6)
    if not slit:
        return
    # The slit it goes into, with leather sewn round it.
    end = path[-2]
    tab = s.patch(120, 110, dark)
    pen(tab, [[(0.10, 0.12), (0.90, 0.12), (0.90, 0.88), (0.10, 0.88), (0.10, 0.12)]], 3, (1.0,) * 3)
    for a in np.linspace(0.14, 0.86, 8):
        for v in (0.10, 0.90):
            tab.line([(a - 0.03, v), (a + 0.03, v)], 0.026, thread)
    grid = np.array([[[*(end[:2] + side * a + d * b), min(z(*(end[:2] + side * a + d * b)), end[2] + 0.004) - 0.004] for a in np.linspace(-0.030, 0.030, 5)] for b in np.linspace(-0.004, 0.042, 4)])
    s.part.sheet(grid, 0.003, tab, "chest", away=end + [0, 0, 1.0])
