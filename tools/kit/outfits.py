"""Clothes and armour, each a whole outfit from the neck down: plain clothes,
then cloth, leather and plate, common and rare. Red is the character's main
colour, green its trim, blue its skin."""

import math

import numpy as np

from body import (
    ANKLE,
    ELBOW,
    KNEE,
    PALM,
    SHOULDER,
    WRIST,
    angles,
    arm,
    arm_radius,
    arm_z,
    boot,
    boot_point,
    hand,
    leg,
    leg_point,
    leg_x,
    on_leg,
    on_torso,
    ring,
    shell,
    sleeve,
    torso,
    trouser,
    trunk,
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

# What long hair hangs on behind the neck.
NAPE = (0.0, 1.43, -0.10)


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

    def under_hair(self, back):
        """Long hair lies on this: it hangs `back` metres further from the body (`loose` in herohair.py)."""
        self.bones["nape"] = ("chest", (NAPE[0], NAPE[1], NAPE[2] - back))

    def gives_way(self, hold, share=70, wide=(0.04, 0.13), high=(1.37, 1.20), round_=(88, 122), bow=None, takes=0.0, hem=None):
        """`hold`, the weights of cloth over the shoulders, so that behind the arms it gives way to an elbow that goes back
        (`share` hundredths of the way). `cloth_over` moves what lies on the arm; the cloth behind it stayed at the back, and at
        every step of a run the elbow came through it. An arm that hangs or goes forward does not move it. `bow`: another
        `wide` for the left side, where a bow lies on the back (see `gives` of `sling`); `takes`: how much it also takes of what goes with the arm;
        `hem`: (from, to, share): cloth that reaches far below the elbow gives way less and less towards its hem, or it stands out like a wing."""
        for side, m in (("left", 1), ("right", -1)):
            self.bones[f"{side}BehindFollow{share}"] = (side + "Shoulder", (SHOULDER[0] * m, *SHOULDER[1:]))

        def near(v):
            out = hold(v)
            x, a = np.abs(v[:, 0]), np.abs(np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.012)))
            left = v[:, 0] > 0
            k = np.where(left, smooth(*(bow or wide), x), smooth(*wide, x)) * smooth(*high, v[:, 1]) * smooth(*round_, a)
            if hem:
                k = k * (hem[2] + (1 - hem[2]) * smooth(hem[0], hem[1], v[:, 1]))
            moved = 0
            for n in out:
                gone = out[n] * k * (takes if "Over" in n else 1)
                out[n], moved = out[n] - gone, moved + gone
            return {**out, f"leftBehindFollow{share}": moved * left, f"rightBehindFollow{share}": moved * ~left}

        return near

    def rides(self, first, way):
        """What was made since chunk `first` lies on cloth that gives way, and goes with it: `way` is that cloth's `gives_way`."""
        whole = lambda w: w if callable(w) else lambda v: {n: np.zeros(len(v)) + k for n, k in ({w: 1.0} if isinstance(w, str) else w).items()}
        for c in self.part.chunks[first:]:
            c[4] = way(whole(c[4]))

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

    def drops(self, top, half, front, rear, hem, share, soft=0.05, shins=(0, 0), sides=None, belt=None, shared=False, falls=None):
        """`hinges` for long cloth, with a second joint where it folds over a knee or on the floor when somebody sits or
        kneels (scene/models/lap.ts). `front` and `rear`: its height and depth in each half, `hem`: how low the cloth
        ends. `shins`: how many hundredths of the way the lower part goes with a bent knee while somebody walks. `sides`: for a wide
        skirt, between which angles round her (0 is in front) the front half gives way to the rear one. Of somebody who sits, one
        lies on the knees and the other on the floor: where they part within a hand's breadth, the lining comes out in scraps.
        `belt`: how deep the front joint at the belt lies. Deeper than usual, the lap lies lower, under the hands, while the cloth
        keeps its distance before the shins. `shared`: other outfits in the same file have skirts too. Then its hem says
        which joint at the belt is its own (scene/models/lap.ts); `share` and `shins` have to be others than theirs, for they name the joints.
        `falls`: between which angles round her the front half, over raised knees, no longer lies along the shin but falls down beside
        it; between the knees, nearer to the middle than its third number, it falls as well. Without it the cloth ends as a lid over the knees, and its lining shows."""
        self.hinges(top, half, belt or front[1] * 0.6, rear[1] * 0.6, share)
        for side, m in (("left", 1), ("right", -1)):
            for name, (y, z), shin in (("Front", front, shins[0]), ("Back", rear, shins[1])):
                self.bones[f"{side}{name}Drop{shin}"] = ("hips", (half * m, y, z))
                self.bones[f"{side}{name}Hem{share if shared else ''}"] = (f"{side}{name}Drop{shin}", (half * m, hem, z))

            if falls:
                self.bones[f"{side}Beside{shins[0]}"] = ("hips", ((half + 0.10) * m, front[0], front[1] - 0.12))
                self.bones[f"{side}Between{shins[0]}"] = ("hips", (0.02 * m, front[0], front[1]))

        def near(v):
            left, ahead = smooth(-0.085, 0.085, v[:, 0]), smooth(-0.09, 0.07, v[:, 2])
            if sides:
                ahead = smooth(sides[1], sides[0], np.degrees(np.arctan2(np.abs(v[:, 0]), v[:, 2] + 0.02)))
            out = {}
            for a, i in (("left", left), ("right", 1 - left)):
                for b, j, (y, _), shin in (("Front", ahead, front, shins[0]), ("Back", 1 - ahead, rear, shins[1])):
                    low = smooth(y + soft, y - soft, v[:, 1])
                    out[f"{a}{b}Follow{share}"], out[f"{a}{b}Drop{shin}"] = i * j * (1 - low), i * j * low
                if falls:
                    drop, middle = f"{a}FrontDrop{shins[0]}", smooth(falls[2], falls[2] * 0.2, np.abs(v[:, 0]))
                    beside = smooth(*falls[:2], np.degrees(np.arctan2(np.abs(v[:, 0]), v[:, 2] + 0.02)))
                    whole = out[drop]
                    out[f"{a}Between{shins[0]}"], out[f"{a}Beside{shins[0]}"] = whole * middle, whole * (1 - middle) * beside
                    out[drop] = whole * (1 - middle) * (1 - beside)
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
        g = np.array(
            [
                [on_torso((b + sway * d) * D, max(h, y - 0.034), off)[0] + np.array([0, min(0, h - y + 0.034), 0.34 * d]) for b, h, d in zip(*row)]
                for row in zip(aa, yy, drop)
            ]
        )
        self.part.sheet(g, 0.005, patch, self.low, away=g.mean(1) - [0, 0, 0.1], lining_patch=lining)

    def orb_ring(self, angle, y, metal, hide, off=0.060, closed=False):
        """A tab of leather on the belt, a ring in it, and three claws under the ring that carry an orb. `closed`: they meet in a drop below."""
        top, f = on_torso(angle * D, y, off)
        out = unit(f[2] * [1, 0, 1])
        side = np.cross([0, 1.0, 0], out)
        mid = top + out * 0.040 - np.array([0, 0.088, 0])
        self.part.tube(
            spline(np.array([top + [0, 0.026, 0], top + out * 0.012 + [0, 0.004, 0], top + out * 0.030 - [0, 0.032, 0], mid + [0, 0.056, 0] - out * 0.004]), 9),
            0.014,
            hide,
            "hips",
            sides=6,
            flat=0.32,
            up=out,
        )
        self.part.blob(top + out * 0.014 + [0, 0.004, 0], (0.0075, 0.0075, 0.005), metal, "hips", axes=np.stack([side, [0, 1.0, 0], out]), n=6)
        c = np.linspace(0, TAU, 25)[:-1]
        self.part.tube(mid + np.cos(c)[:, None] * side * 0.046 + np.sin(c)[:, None] * out * 0.046, 0.0048, metal, "hips", loop=True, up=(0, 1, 0), sides=6)
        for k in (0.5, 0.5 + TAU / 3, 0.5 + 2 * TAU / 3):
            way = side * math.cos(k) + out * math.sin(k)
            e = np.linspace(0, math.pi / 2 if closed else 1.25, 9 if closed else 7)
            self.part.tube(
                mid + way * (0.046 * np.cos(e))[:, None] - np.array([0, 1.0, 0]) * (0.047 * np.sin(e))[:, None],
                np.linspace(0.0050, 0.0030, len(e)),
                metal,
                "hips",
                sides=5,
            )
        e = np.linspace(0, math.pi, 11)
        self.part.tube(mid + side * (0.046 * np.cos(e))[:, None] + np.array([0, 1.0, 0]) * (0.054 * np.sin(e))[:, None], 0.0042, metal, "hips", sides=5)
        if closed:
            self.part.blob(mid - np.array([0, 0.052, 0]), (0.0085, 0.0110, 0.0085), metal, "hips", n=6)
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
        self.part.blob(
            c + frame[1] * h * 0.42 + frame[2] * d * 0.12, (w * 1.07, h * 0.62, d * 1.02), self.plain(LEATHER_DARK), near, axes=frame, square=(0.6, 0.5), n=6
        )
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

    def skirt(
        self,
        name,
        top,
        long,
        patch,
        lining,
        span=(-180, 180),
        off=0.014,
        flare=0.12,
        pleats=9,
        deep=0.012,
        rows=16,
        cols=61,
        swing=True,
        cut=None,
        back=None,
        thick=0.004,
        open_out=0.0,
        stiff=2.6,
    ):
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
            [
                [0.066, 0.058, 0.07],
                [0.102, 0.072, 0.09],
                [0.148, 0.092, 0.108],
                [0.19, 0.112, 0.122],
                [0.216, 0.128, 0.132],
                [0.23, 0.138, 0.142],
                [0.242, 0.146, 0.154],
                [0.25, 0.152, 0.166],
            ],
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
        top = hi + point * np.exp(-(((np.minimum(aa, 360 - aa) - gap) / 22) ** 2))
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
        p = np.stack(
            [
                aa * w,
                1.40 - 0.17 * tt * big,
                -0.098 - (0.045 * np.sin(np.clip(tt * 1.1 + 0.15, 0, 1) * math.pi) + 0.012) * np.sqrt(np.clip(1 - aa**2, 0, 1)) * big,
            ],
            -1,
        )
        self.part.sheet(p, 0.006, patch, "chest", away=(0, 1.32, 0), lining_patch=lining)
        return self

    # --- armour plates ------------------------------------------------------------------

    def hang(self, p):
        """From a frame where the arm hangs (out, up, forward from the shoulder) to the rest pose."""
        p = np.asarray(p, float)
        return np.stack([SHOULDER[0] - p[..., 1], SHOULDER[1] + p[..., 0], SHOULDER[2] + p[..., 2]], -1)

    def dome(
        self, radii, deg, patch, thick=0.004, pole=(0.82, 0.57, 0), centre=(0, 0, 0), weights="leftUpperArm", inner=0, ridge=0.0, lip=0.0, frame=None, rows=9
    ):
        """A cap over the shoulder, from its pole down to `deg` degrees; from `inner` on, only a band of it."""
        k = unit(pole)
        i = unit(np.cross((0, 0, 1), k))
        j = np.cross(k, i)
        b = np.linspace(0, TAU, 33)
        c = np.linspace(inner * D if inner else 0.02, deg * D, rows)
        bb, cc = np.meshgrid(b, c)
        r = 1 + ridge * np.exp(-((np.sin(bb) / 0.16) ** 2)) * np.sin(cc) + lip * smooth(deg * D * 0.86, deg * D, cc)
        q = (k * (np.cos(cc) * r)[..., None] + i * (np.sin(cc) * np.cos(bb) * r)[..., None] + j * (np.sin(cc) * np.sin(bb) * r)[..., None]) * np.asarray(
            radii
        ) + np.asarray(centre)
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
    import flesh

    skin = s.patch(120, 120, (SKIN, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    m = s.part.mark()
    flesh.hand(s.part, skin, nails=s.patch(24, 24, (SKIN, 212)))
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


def boots(
    s,
    colour,
    top=0.36,
    off=0.006,
    sole=LEATHER_DARK,
    cuff=None,
    cuff_drop=0.07,
    straps=(),
    clasp=None,
    laces=False,
    trim=None,
    seed=8,
    wide=0.0,
    cols=25,
    rows=22,
    drawn=False,
):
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
        s.part.grid(
            g[-1:] * 1.0 + np.array([[[0, 0, 0]], [[0, 0.004, 0]]]) - np.stack([np.zeros_like(g[-1]), unit((g[-1] - [leg_x(top), 0, 0]) * [1, 0, 1]) * 0.006]),
            s.plain(DARK),
            leg,
        )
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
    p.creases(
        [
            ([(0.36, 0.42), (0.42, 0.62), (0.40, 0.9)], 14),
            ([(0.64, 0.42), (0.58, 0.62), (0.60, 0.9)], 14),
            ([(0.12, 0.5), (0.15, 0.75), (0.1, 0.95)], 16),
            ([(0.88, 0.5), (0.85, 0.75), (0.9, 0.95)], 16),
        ],
        0.9 if pale(p) else 0.8,
        3.5,
    )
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
    """Who wears no armour: `starter.py`."""
    import starter

    starter.outfit(s)


def cloth_common(s):
    """`gown.py`."""
    import gown

    gown.outfit(s)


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
        s.part.sheet(
            rows,
            0.003,
            patch,
            lambda q: {"hips": 1 - 0.7 * np.clip((1.03 - q[:, 1]) / 0.3, 0, 1), side_leg: 0.7 * np.clip((1.03 - q[:, 1]) / 0.3, 0, 1)},
            (0.3, 0.05, 0.36, 0.95),
            (0.3, 0.05, 0.36, 0.95),
            away=(0, 0.9, 0),
        )


def cloth_rare(s):
    """A master's robe: petals of blue wool over a pale one, sewn with silver branches."""
    import vesper

    vesper.outfit(s)


def leather_common(s):
    """`hide.py`."""
    import hide

    hide.outfit(s)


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
    """A master huntsman's: hide shaped into leaves, edged with silver, over a blue coat."""
    import hunt

    hunt.outfit(s)


def plate_front(s, p, lo, off, ridge, neck=0.075, thick=0.006, side=1.33):
    hi = lambda a: (
        1.385 - neck * np.exp(-((a / 26) ** 2)) - (1.385 - side) * np.exp(-(((np.abs(a) - 90) / 34) ** 2)) - 0.025 * np.exp(-(((180 - np.abs(a)) / 40) ** 2))
    )
    bulge = lambda a, t: (
        off
        + 0.009 * np.exp(-((a / 70) ** 2)) * np.sin(np.clip(t * 1.15, 0, 1) * math.pi)
        + ridge * np.exp(-((a / 5.0) ** 2)) * np.sin(np.clip(t, 0, 1) * math.pi) ** 0.6
    )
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
            s.rim(
                np.stack(
                    [c[0] + 0.066 * np.sin(74 * D) * np.cos(b), c[1] + 0.064 * np.sin(74 * D) * np.sin(b), c[2] + np.full(21, 0.078 * math.cos(74 * D))], 1
                ),
                0.003,
                gold,
                w,
                up=(0, 0, 1),
            )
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
    """`mail.py`."""
    import mail

    mail.outfit(s)


def plate_rare(s):
    """`laurel.py`."""
    import laurel

    laurel.outfit(s)


def mannequin(s):
    """TRIAL: `mannequin.py`."""
    import mannequin

    mannequin.outfit(s)


def uniform(s):
    """The adventurers' guild's, for its desks: `uniform.py`."""
    import uniform

    uniform.outfit(s)


OUTFITS = {
    "uniform": uniform,
    "mannequin": mannequin,
    "plain": plain_clothes,
    "cloth:common": cloth_common,
    "cloth:rare": cloth_rare,
    "leather:common": leather_common,
    "leather:rare": leather_rare,
    "plate:common": plate_common,
    "plate:rare": plate_rare,
}
# What carries a shield, a bow or a long weapon on the back, over each of these: a part of its own, shown with such a thing only
# (`STRAPPED` in scene/models/kit.ts).
STRAPS = {
    "plain": "starter",
    "cloth:common": "gown",
    "cloth:rare": "vesper",
    "leather:common": "hide",
    "leather:rare": "hunt",
    "plate:common": "mail",
    "plate:rare": "laurel",
}
FOLK = ("town:shirt", "town:apron", "town:skirt", "town:housework", "town:tunic", "town:jerkin", "town:guard")  # folk.py, guild.py
# In the file of the body: what a beginner and the town wear. Each set of armour is a file of its own, with its strap.
NAMES = [f"outfit:{n}" for n in ("plain", *FOLK, "strap:plain")]
SETS = {n: [f"outfit:{n}", *([f"outfit:strap:{n}"] if n in STRAPS else [])] for n in OUTFITS if n != "plain"}


def make(name):
    from pack import Entry

    s = Suit(name)
    name_ = name.removeprefix("outfit:")
    if name_.startswith("strap:"):
        import importlib

        worn = Suit(name)
        one = importlib.import_module(STRAPS[name_.removeprefix("strap:")])
        one.under_strap(worn)
        s.part = Part(Atlas(1536, 224))
        s.part.chunks = list(worn.part.chunks)
        guige(s, *one.STRAP[:2], s.plain(one.STRAP[2], "metal"), one.STRAP[3])
        del s.part.chunks[: len(worn.part.chunks)]
    elif name_ in FOLK:
        import folk
        import guild

        {**folk.OUTFITS, **guild.OUTFITS}[name_](s)
    else:
        OUTFITS[name_](s)
    return Entry(name, s.part, ["main", "trim", "skin"], s.bones, s.springs, sheer=getattr(s, "sheer", False))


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
    s.band(
        [c + f[0] * x + f[2] * z for x, z in ((-h, 0.001), (-h * 0.9, 0.0062), (0, 0.0068), (h * 0.9, 0.0062), (h, 0.001))],
        [f[2]] * 5,
        0.011,
        0.0028,
        s.plain(dark),
        trunk,
    )
    for share in (0.24, 0.74):
        c, f = spot(share, False)
        s.band(
            [c + f[0] * x + f[2] * z for x, z in ((-h, 0.001), (-h * 0.9, 0.0062), (0, 0.0068), (h * 0.9, 0.0062), (h, 0.001))],
            [f[2]] * 5,
            0.020,
            0.0028,
            s.plain(dark),
            trunk,
        )
        turn_ = np.linspace(0, 2 * math.pi, 13)[:-1]
        s.part.tube(
            [c + f[2] * 0.0105 + f[0] * 0.0125 * math.cos(b_) + f[1] * (0.0125 * math.sin(b_) + 0.012) for b_ in turn_],
            0.0026,
            metal,
            trunk,
            sides=5,
            up=f[2],
            loop=True,
        )


def sling(
    s,
    half,
    hide,
    dark,
    metal,
    thread,
    top=1.42,
    grip=(0.055, 1.165),
    foot=(0.165, 0.985),
    slit=True,
    bend=0.42,
    way=None,
    rim=1.372,
    gives=None,
    sewn=False,
    belt=None,
):
    """
    What carries a bow: a strap from under the collar, down the back over everything worn, through a stitched slit (or, without `slit`, open) to the belt,
    with two loops about the grip. The bow (each end `half` from its grip) lies on the back, flat against it; the bones `bow` and
    `bowfoot` say where its grip is and where it points. `bend`: 0 for a staff, which the strap
    then crosses, or it would hide it; `way`: places (x, y) the strap of a staff goes through instead, by its grip;
    `rim`: how high the collar begins that it goes in under; `gives`: how far (hundredths) the bow goes along when the cape under it
    gives way to the left elbow (`gives_way`); `sewn`: the holder is sewn to the cape and the strap ends under it; `belt`: the height at
    which the strap of a staff is held by the belt, and goes with the hips. Call it last.
    """
    z = behind(s.part)
    on, laid = "chest", "chest"
    if gives:
        on = f"leftBehindFollow{gives}"
        s.bones[on] = ("leftShoulder", SHOULDER)
        laid = lambda v: {"chest": 1 - smooth(1.38, 1.26, v[:, 1]), on: smooth(1.38, 1.26, v[:, 1])}
    if belt:
        laid = lambda v: {"hips": smooth(belt + 0.13, belt + 0.01, v[:, 1]), "chest": 1 - smooth(belt + 0.13, belt + 0.01, v[:, 1])}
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
    if sewn:
        end_, slit = 0.10, False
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
    s.part.sheet(
        path[:, None] + across * np.linspace(-1, 1, 5)[None, :, None] * 0.0175 + np.array([0, 0, -0.0022]) * (1 - np.linspace(-1, 1, 5) ** 2)[None, :, None],
        0.0045,
        p,
        laid,
        away=path + [0, 0, 1.0],
        lining_patch=s.plain(dark),
    )
    if staff:
        loops, r, wide, reach, rivet, lies_on = (0.0,), 0.0315, 0.017, 0.017, 0.0048, lambda q, k: float(np.interp(k, u, deep)) - 0.002
    else:
        # The holder: leather sewn to the strap, as thick as the gap between back and bow, and wider than the wood, or the bow would hide it.
        # It turns with the bow when somebody sits down (`bowrest`, scene/figure.ts).
        s.bones["bowrest"] = (on, at(grip))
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
    grid = np.array(
        [
            [[*(end[:2] + side * a + d * b), min(z(*(end[:2] + side * a + d * b)), end[2] + 0.004) - 0.004] for a in np.linspace(-0.030, 0.030, 5)]
            for b in np.linspace(-0.004, 0.042, 4)
        ]
    )
    s.part.sheet(grid, 0.003, tab, "chest", away=end + [0, 0, 1.0])
