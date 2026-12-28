"""The hair a player chooses from. It is laid over the one skull all heads of heroes.py share, as wide in the cheeks as the widest of them."""

import math

import numpy as np

import hair
import heroes
import planes
import outfits
from body import CHIN
from locks import SHOWS, Locks
from mesh import TAU, smooth, spline, unit
from planes import EAR, U

TOP = CHIN + 42 * U
CROWN = np.array([0.0, CHIN + 23 * U, EAR - 1.4 * U])  # the middle of the skull above the ears
REACH = np.array([14.4, 19.0, 15.8]) * U


class Wig(Locks):
    """`rim`: how far down the short hair under it reaches, by the angle; None: he is bald. `head`: of somebody with one of their own."""

    def __init__(self, name, seed, rim, base=196, ground=160, head=None):
        super().__init__(f"hair:{name}", head or heroes.widest(), seed, base=base)
        if rim is None:
            return
        aa, k = np.meshgrid(np.linspace(-180, 180, 49), np.linspace(0, 1, 11))
        edge = np.interp(np.abs(aa), [0, 50, 66, 80, 96, 112, 136, 180], rim)
        self.rim = rim
        self.part.grid(self.skin(aa, 41.6 * (1 - k) + edge * k, 1.5 - 1.1 * (k > 0.99))[0], self.picture(60, 60, base=ground), "head", away=(0, CHIN + 0.12, 0.0))
        self._light(self.part.chunks[-1])

    def fringe(self, base=178, marks=None):
        """The hairline of a free forehead: short points of uneven length, not a ruled edge."""
        was, self.base = self.base, base
        for x, low, w in marks or ((0.6, 30.2, 1.9), (-3.0, 30.8, 1.7), (3.9, 31.0, 1.7), (-6.4, 31.6, 1.8), (7.4, 31.5, 1.9), (-9.6, 31.2, 1.8), (10.6, 30.8, 1.8), (-12.4, 29.4, 1.8), (13.0, 28.8, 1.8), (-14.6, 26.8, 1.7), (15.0, 26.2, 1.7)):
            self.put([(x * 0.98, low + 6.5, 1.0), (x, low + 3.0, 1.5), (x * 1.02 + 0.3, low, 0.7)], w, 0, None, 0.0, front=True, whorl=False, root=0.9, belly=0.4, rows=7, cols=5, bulge=0.6)
        self.base = was

    def put(self, path, w, lines=1, light=None, dark=0.8, s=1, **o):
        return self.lock(path, w, self.painted(w, lines, light, dark), s, **o)

    def over(self, x, up, off):
        """A place over the skull: `x` from -1 to 1 beside the middle, `up` degrees from straight ahead over the crown to the nape, `off` it."""
        x, up, off = np.broadcast_arrays(*(np.asarray(v, float) for v in (x, up, off)))
        r, e = np.sqrt(1 - x**2), np.radians(up)
        d = np.stack([x, r * np.sin(e), r * np.cos(e)], -1)
        return CROWN + d * REACH + unit(d / REACH) * (off * U)[..., None]

    def swept(self, way, wide, light=None, lines=2, dark=0.8, n=16, **o):
        """A lock that lies over the skull along `way`: (beside, up, off) for each place."""
        p = self.over(*np.array(way, float).T)
        self.skins = [self.painted(wide / U / 2, lines, light, dark)]
        out = unit((p - CROWN) / REACH**2)
        self.blade(p, wide, raw=True, up=spline(out, 40), fine=1.6, n=n, **{"sides": 8, "root": 0.7, "belly": 0.45, "tip": 0.04, "thick": 0.42, "cup": 0.25, **o})

    def cap(self, wide=10.0, high=3.6):
        """The crown: the roots of all locks close over one small swell."""
        a, e = np.meshgrid(np.linspace(0, TAU, 25), np.linspace(1.57, -0.55, 8))
        paint = self.picture(240, 100, lines=[([(c, 0.12), (c + 0.02, 0.45), (c + 0.05, 0.85)], 2, 0.75) for c in (0.15, 0.62, 1.10, 1.55)])
        r = wide * U * np.cos(e)
        self.part.grid(np.stack([r * np.sin(a), TOP + high * U * np.sin(e), r * np.cos(a) - 0.004], -1), paint, "head", (0, 0, SHOWS, 1), away=(0, CHIN + 0.12, 0))
        self._light(self.part.chunks[-1])
        self.part.chunks[-1][5] = 0.0

    def fall(self, seams, hems, off=((0, 3.4), (10, 3.7), (22, 3.7), (33, 3.2), (42, 3.0)), swell=0.9, flat=1.3, front=34.0, lights=((0.36, 0.72), (1.22, 1.64)), parting=None, points=0.0):
        """Straight heavy hair all round the back as one surface, from the crown to a cut hem, so that no edge of a lock shows on it.
        `seams`: the angles, 0 to 360, at which one sheet lies against the next, `hems`: how far down each sheet reaches; between them
        the hair swells by `swell`; straight behind it lies closer by `flat`, or the head gets too deep in profile. In front of the outer seams it goes on under the fringe down to `front`, lower at the temples.
        `parting`: places (beside, ahead of the middle) over the crown along which the hair is parted, from the brow back.
        `points`: how much higher the hem ends between two sheets: each of them then runs out in one broad point."""
        n, m = (11, 46) if hair.CLOSE else (7, 26)
        s = np.linspace(0, 1, n)
        s = 0.5 * s + 0.5 * (0.5 - 0.5 * np.cos(np.pi * s))
        a = np.concatenate([lo + (hi - lo) * s[:-1] for lo, hi in zip(seams, seams[1:])] + [[seams[-1]]])
        c = np.concatenate([2 * s[:-1] - 1 for _ in hems] + [[1.0]])
        joined = [hems[0], *(0.5 * (x + y) for x, y in zip(hems, hems[1:])), hems[-1]]
        end = np.interp(a, sorted([*seams, *(0.5 * (x + y) for x, y in zip(seams, seams[1:]))]), [h for x, y in zip(joined, [*hems, 0]) for h in (x, y)][:-1])
        end = end + 1.3 * np.abs(c) ** 3 + points * np.abs(c) ** 1.4
        lift = lambda a, y: np.interp(y, *zip(*off)) - flat * np.clip(-np.cos(np.radians(a)), 0, 1) ** 1.5 * smooth(41, 30, y) * smooth(4, 14, y)

        def over(a, end, c, m):
            # Close together over the dome, further apart where it hangs.
            k = np.linspace(0, 1, m)[:, None]
            y = np.where(k < 0.42, 41.9 - 11.9 * (1 - np.cos(k / 0.42 * np.pi / 2)), 30 + (end - 30) * (k - 0.42) / 0.58)
            grow = smooth(37, 26, y)
            q = self.skin(a, y, lift(a, y) + swell * grow * (np.sqrt(np.clip(1 - c * c, 0, 1)) - 0.35))[0]
            return y, q

        def parted(q):
            if parting is None:
                return q
            # Room for the strip that lies in it.
            d = np.linalg.norm(q[..., None, [0, 2]] - (spline(parting, 60) * U + [0, EAR]), axis=-1).min(-1) / U
            return q - np.stack([d * 0, 1.5 * smooth(5.0, 2.0, d) * U, d * 0], -1) * smooth(30, 36, (q[..., 1:2] - CHIN) / U)

        y, q = over(a, end, c, m)
        q = parted(q)
        top = np.repeat(q[:1].mean(1, keepdims=True) + [0, 0.10 * U, 0], len(a), 1)
        # At the hem it turns in, so that it has a thickness.
        turn = [self.skin(a, end + u, lift(a, end) - d)[0] for u, d in ((0.3, 1.0), (2.6, 1.8))]
        q = np.concatenate([top, q, *(t[None] for t in turn)])
        long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q[:-2], axis=0), axis=-1).mean(1))]
        vs = np.r_[long / long[-1] * 0.985, 0.995, 1.0]

        rng, at = self.rng, lambda x: 2 * (x - seams[0]) / (seams[-1] - seams[0])
        tones, lines = [], []
        for lo, hi in zip(seams, seams[1:]):
            x, w = at(lo), at(hi) - at(lo)
            tones.append([(x + w, 0.30), *((x + w * (1 - d), t) for d, t in ((0.10, 0.45), (0.24, 0.70), (0.34, 0.99))), (x + w, 0.99)])
            lines.append(([(x + w, 0.27), (x + w, 0.6), (x + w, 1.0)], 5, 0.46))
            for v in np.linspace(0.16, 0.80, 4):
                v, t = v + rng.uniform(-0.06, 0.06), rng.uniform(0.40, 0.66)
                lines.append(([(x + w * v, t), (x + w * (v + 0.01), (t + 0.97) / 2), (x + w * v, rng.uniform(0.93, 1.0))], 3.0 if v < 0.6 else 4.0, 0.66))
        shine = [band for x, z in lights for band in self.torn(0.47, 0.045, x, z, 3)]
        self.part.grid(q, self.picture(1000, 470, tones, lines, shine), "head", (0, 0, SHOWS, 1), away=(0, CHIN + 0.12, 0), vs=vs)
        self._light(self.part.chunks[-1])
        a = np.linspace(seams[-1] - 360, seams[0], 19)
        low = np.interp(np.abs(a), [0, 44, 62, 80], [front, front, front - 9, front - 15])
        q = parted(over(a, low, a * 0 + 1, 14)[1])
        self.part.grid(np.concatenate([np.repeat(top[:1, :1], 19, 1), q]), self.picture(60, 60), "head", away=(0, CHIN + 0.12, 0))
        self._light(self.part.chunks[-1])
        if parting is not None:
            self._parting(parting, lift)

    def _parting(self, line, lift, wide=7.5):
        """The strip along a parting: fine enough for its fold; its edges sink into the hair around it."""
        n, m = (30, 23) if hair.CLOSE else (15, 13)
        p = spline(line, n)
        t, w = np.linspace(0, 1, n), np.linspace(-1, 1, m)
        w = np.sign(w) * np.abs(w) ** 1.5
        ahead = np.gradient(p, axis=0)
        side = np.stack([-ahead[:, 1], ahead[:, 0]], 1) / np.linalg.norm(ahead, axis=1)[:, None]
        side *= np.sign(side[:, :1])
        d = np.abs(w) * (wide * (1 - 0.75 * smooth(0.55, 1.0, t)))[:, None]
        xz = p[:, None] + side[:, None] * (np.sign(w) * d)[..., None]
        # How high the hair lies at each place.
        ys = np.linspace(26, 41.9, 60)
        high = np.zeros(xz.shape[:2])
        for i, j in np.ndindex(*high.shape):
            x, z = xz[i, j]
            a = math.degrees(math.atan2(x, z))
            q = self.skin(a, ys, lift(a, ys))[0] / U
            high[i, j] = np.interp(-math.hypot(x, z), -np.hypot(q[:, 0], q[:, 2] - EAR / U), q[:, 1])
        open_ = smooth(1.0, 0.6, t)[:, None]
        high += 0.15 + open_ * (0.35 * np.exp(-(((d - 3.0) / 1.8) ** 2)) - 1.3 * np.exp(-((d / 0.9) ** 2)))
        high -= 1.6 * np.maximum(smooth(0.45, 1.0, np.abs(w))[None], np.maximum(smooth(0.12, 0.0, t), smooth(0.66, 1.0, t))[:, None])
        lines = [([(1, 0.0), (1, 0.35), (1, 0.80)], 15, 0.30)]
        q = np.stack([xz[..., 0], high, xz[..., 1] + EAR / U], -1) * U
        self.part.grid(q, self.picture(300, 300, [], lines, base=int(self.base * 0.98)), "head", (0, 0, SHOWS, 1), away=(0, CHIN + 0.12, 0))
        self._light(self.part.chunks[-1])
        self.part.chunks[-1][5] = 0.0

    def gathered(self, start, past, knot, seams, off=2.6, swell=0.8, flat=1.2, ground=None, tight=0.0):
        """Hair combed to one place, as one surface for each side of a parting: from `start`, (angle, height) for places along the hairline and
        back along the parting, every strand is drawn round the skull towards its place in `past` and on to `knot`; without that the shortest way
        from the brow to the nape leads across the face. Where two such surfaces overlap, give one a higher `off`. `seams`: where along `start`, from 0 to 1, one sheet
        lies against the next; between them the hair swells; `tight`: how much closer to the skull it lies on its last half, where it is pulled. A surface has no lock that could stand off at the crown."""
        n, m = (9, 40) if hair.CLOSE else (6, 22)
        high = 24.0
        s = np.concatenate([np.linspace(lo, hi, n, endpoint=False) for lo, hi in zip(seams, seams[1:])] + [[seams[-1]]])
        c = np.concatenate([np.linspace(-1, 1, n, endpoint=False) for _ in seams[1:]] + [[1.0]])

        def way(a, y):
            q = self.skin(a, y, 0.0)[0] - [0, CHIN + high * U, 0]
            return unit(q)

        a, y = np.array(start, float).T
        d, by = way(a, y), way(*np.array(past, float).T)
        k = np.r_[0, np.cumsum(np.linalg.norm(np.diff(d, axis=0), axis=1))]
        first, over = (unit(np.stack([np.interp(s, k / k[-1], q[:, j]) for j in range(3)], 1)) for q in (d, by))
        last = way(np.array([knot[0]]), np.array([knot[1]]))[0]
        t = np.linspace(0, 1, m)[:, None, None]

        def between(p, q):
            w = np.maximum(np.arccos(np.clip((p * q).sum(-1, keepdims=True), -1, 1)), 1e-4)
            return (np.sin((1 - t) * w) * p + np.sin(t * w) * q) / np.sin(w)

        d = unit(between(between(first[None], over[None]), between(over[None], last[None, None])))
        # Where a ray from the middle of the skull comes out of it.
        turn, up = np.degrees(np.arctan2(d[..., 0], d[..., 2])), d[..., 1]
        flat = np.hypot(d[..., 0], d[..., 2])
        lo, hi = np.zeros(turn.shape), np.full(turn.shape, 40.0)
        for _ in range(26):
            r = (lo + hi) / 2
            y = high + r * up
            q = self.skin(turn, np.minimum(y, 41.9), 0.0)[0]
            out = (r * flat * U > np.hypot(q[..., 0], q[..., 2])) | (y > 41.9)
            lo, hi = np.where(out, lo, r), np.where(out, r, hi)
        y = high + lo * up
        tt = t[..., 0]
        rise = off * (0.25 + 0.75 * smooth(0, 0.16, tt)) + swell * (np.sqrt(np.clip(1 - c * c, 0, 1)) - 0.35) * smooth(0.02, 0.2, tt) * (1 - 0.5 * smooth(0.75, 1, tt))
        p = np.stack([d[..., 0], d[..., 1], d[..., 2]], -1) * (lo * U)[..., None] + [0, CHIN + high * U, 0]
        rise = rise - flat * np.clip(-np.cos(np.radians(turn)), 0, 1) ** 1.5 * smooth(41, 32, y) * smooth(4, 14, y) * smooth(0, 0.3, tt)  # or the head gets too deep in profile
        pull = tight * smooth(0.35, 0.65, tt) * smooth(1.0, 0.88, tt)
        rise = np.maximum(rise - pull, (off - 0.5) * smooth(0, 0.12, tt) - pull)  # but never into the dark cap below it
        p = p + unit(d) * (rise * U)[..., None]
        # Turned in at the hairline, so that it has a thickness.
        p = np.concatenate([(p[:1] - unit(d[:1]) * 1.6 * U + (p[1:2] - p[:1]) * 0.5), p])
        at, rng = lambda x: 2 * (x - seams[0]) / (seams[-1] - seams[0]), self.rng
        tones, lines = [], []
        for lo_, hi_ in zip(seams, seams[1:]):
            x, wide = at(lo_), at(hi_) - at(lo_)
            tones.append([(x + wide, 0.05), (x + wide * 0.88, 0.25), (x + wide * 0.74, 0.60), (x + wide * 0.70, 0.99), (x + wide, 0.99)])
            lines.append(([(x + wide, 0.03), (x + wide, 0.5), (x + wide, 1.0)], 5, 0.50))
            for v in np.linspace(0.18, 0.78, 3):
                a0 = rng.uniform(0.02, 0.42)
                lines.append(([(x + wide * v, a0), (x + wide * (v + 0.02), a0 + 0.22), (x + wide * v, min(1.0, a0 + rng.uniform(0.4, 0.58)))], 3.2, 0.68))
        shine = [band for q in (0.25, 1.05) for band in self.torn(0.30, 0.045, q, q + rng.uniform(0.4, 0.6), 3)]
        self.part.grid(p, self.picture(900, 420, tones, lines, shine, base=ground), "head", (0, 0, SHOWS, 1), away=(0, CHIN + 0.12, 0))
        self._light(self.part.chunks[-1])
        return p

    def nape(self, ends=((174, 3.6, 2.6), (156, 4.4, 2.6), (138, 6.0, 2.6), (120, 9.6, 2.5), (108, 19.6, 2.2)), before=12.6):
        """Cropped and darker: the nape, round the ears, and a short broad point before each."""
        was, self.base = self.base, 170
        for m in (-1, 1):
            for a, end, w in ends:
                top, u = 24 + (180 - a) * 0.05, self.rng.uniform(-0.8, 0.8)
                self.put([(a, top, 1.4), (a, (top + end) / 2 + 3, 1.9), (a - 3, (top + end) / 2 - 2, 1.8), (a - 7, end + u, 1.7)], w, 1, None, 0.5, m, whorl=False, root=0.9)
            self.put([(64, 31, 1.6), (69, 26, 2.2), (71.5, 19, 1.7), (72, before, 1.1)], 1.8, 1, None, 0.0, m, whorl=False, root=0.8)
            self.put([(86, 32, 1.6), (90, 29.5, 2.2), (92, 26.6, 1.8)], 2.2, 1, None, 0.0, m, whorl=False, root=0.9, rows=9)
        self.base = was


SHORT = [32, 30, 26, 21, 19, 11, 6.5, 5.0]


def tousled():
    """Thick, down to the brows and over the tops of the ears, every end its own way: he got up and went."""
    h = Wig("he-tousled", 31, SHORT)
    h.nape()
    for a, end, off, w, light in ((-168, 11, 5.2, 4.2, 0), (166, 12, 5.4, 4.2, 1), (-142, 13, 5.6, 4.0, 1), (140, 12, 5.6, 4.0, 0), (-118, 18.5, 6.4, 4.0, 0), (118, 17.5, 6.6, 4.2, 1), (-94, 17.5, 6.4, 3.6, 1), (95, 19.0, 6.2, 3.6, 0), (-74, 15.5, 5.0, 2.8, 0), (75, 14.5, 5.2, 2.8, 0)):
        h.put([(a * 0.92, 41, 2.2), (a * 0.98, 36, 4.8), (a * 1.02, (35 + end) / 2, 5.6), (a * 0.95, end, off)], w, 2, (0.42, 0.05) if light else None, belly=0.5, tip=1.25)
    for path, w, lines, light in [
        ([(12, 41, 2.2), (15.5, 36.6, 4.8), (17.8, 30, 4.4), (18.2, 23.5, 3.8), (16.4, 18.0, 3.4)], 2.8, 1, None),
        ([(-12, 41, 2.2), (-15.5, 36.6, 4.8), (-17.8, 30, 4.4), (-18.0, 24, 3.8), (-17.4, 18.6, 3.4)], 2.8, 1, None),
        ([(7, 41, 2.2), (10.5, 37.6, 5.2), (13.4, 32, 4.7), (13.6, 26.6, 4.0), (10.6, 22.2, 3.3)], 3.0, 2, (0.48, 0.05)),
        ([(-7, 41, 2.2), (-10.0, 37.6, 5.2), (-13.2, 32, 4.7), (-14.4, 26.8, 4.0), (-12.8, 21.0, 3.4)], 3.0, 2, (0.48, 0.05)),
        ([(3, 41, 2.2), (5.4, 38, 5.5), (7.4, 32.6, 4.9), (7.0, 27.0, 4.1), (3.8, 22.8, 3.3)], 2.8, 2, None),
        ([(-3, 41, 2.2), (-4.6, 38, 5.5), (-7.0, 32.6, 4.9), (-8.0, 27.4, 4.1), (-6.0, 22.0, 3.3)], 2.7, 1, None),
        ([(0, 41, 2.2), (0.8, 38.4, 5.8), (0.0, 33.2, 5.0), (-1.8, 28.4, 4.0), (-1.4, 23.6, 3.0)], 2.2, 2, (0.48, 0.05)),
    ]:
        h.put(path, w, lines, light, front=True, tip=1.2)
    h.cap()
    for i, (x, a, dx, da, off, w) in enumerate(((0.10, 74, 0.34, -22, 7.0, 0.026), (-0.12, 80, -0.30, -26, 6.8, 0.026), (0.22, 104, 0.40, 14, 7.0, 0.028), (-0.20, 108, -0.42, 18, 7.2, 0.028), (0.02, 120, 0.10, 32, 7.2, 0.030))):
        h.swept([(x - 0.3 * dx, a - 0.3 * da, 1.0), (x + 0.2 * dx, a + 0.2 * da, 4.4), (x + 0.7 * dx, a + 0.7 * da, 5.6), (x + 1.2 * dx, a + 1.2 * da, off)], w, (0.4, 0.05) if i % 2 else None)
    return h


def swept():
    """Up from the brow and back, in broad blades with the wind in them; the sides are short, the forehead is free."""
    h = Wig("he-swept", 32, [33.0, 31.5, 27, 21, 19, 11, 6.5, 5.0])
    h.nape()
    h.fringe()
    # The sides, brushed back over the ears.
    for m in (-1, 1):
        for a, y, w, o, light in ((58, 30, 2.6, 2.4, 0), (62, 33.5, 3.0, 3.0, 1), (84, 27.5, 2.8, 2.6, 0)):
            h.put([(a - 6, y - 0.5, 0.8), (a + 14, y + 1.2, o + 0.8), (a + 40, y - 1.2, o + 1.8), (a + 66, y - 5.0, o + 2.8)], w, 2, (0.46, 0.05) if light else None, 0.7, m, whorl=False, root=0.55, belly=0.4, tip=1.2)
    # Behind, from the crown down.
    for a, end, off, w, light in ((180, 13, 5.6, 4.2, 1), (154, 15, 5.8, 4.2, 0), (-154, 14, 5.8, 4.2, 0), (128, 18, 6.2, 4.0, 1), (-128, 19, 6.2, 4.0, 1)):
        h.put([(a, 41, 2.0), (a, 35, 4.6), (a, (34 + end) / 2, 5.2), (a * 0.97, end, off)], w, 2, (0.40, 0.05) if light else None, belly=0.5, tip=1.25)
    h.cap(9.0, 3.0)
    # From the hairline: the outer ones first, the middle ones on them, longest and highest.
    for x, dx, w, rise, long, light, lines in ((0.72, 0.16, 0.030, 5.0, 104, None, 2), (-0.72, -0.16, 0.030, 5.0, 100, None, 2), (0.48, 0.16, 0.034, 7.0, 116, (0.40, 0.05), 2), (-0.50, -0.14, 0.034, 6.6, 112, None, 2), (0.24, 0.12, 0.034, 8.8, 126, None, 2), (-0.28, -0.16, 0.034, 8.4, 120, (0.40, 0.05), 2), (-0.02, 0.05, 0.036, 9.6, 132, (0.42, 0.05), 2)):
        h.swept([(x, 25 + 11 * abs(x), 0.5), (x + 0.05 * dx, 41 + 8 * abs(x), rise * 0.66), (x + 0.3 * dx, 66, rise * 0.82), (x + 0.7 * dx, 0.55 * long + 32, rise * 0.86), (x + dx, long + 14, rise * 1.32)], w, light, lines, n=20, root=0.55, belly=0.42)
    # One lock has fallen forward again.
    h.put([(-5.0, 36.0, 3.6), (-7.4, 34.6, 5.0), (-9.4, 30.5, 4.4), (-9.2, 25.4, 3.0)], 1.3, 1, None, front=True, whorl=False, root=0.4, belly=0.4)
    return h


def cropped():
    """Short all over, a little longer on top and brushed forward: easy under a helmet."""
    h = Wig("he-cropped", 33, [34.2, 33.5, 27.5, 20, 19, 10, 6.0, 4.6], ground=176)
    # The temples run in, and what is brushed forward lies in a few tufts, one longer than the next.
    h.fringe(186, ((-13.6, 32.6, 1.5), (-12.0, 33.6, 1.5), (12.4, 33.4, 1.5), (14.0, 32.4, 1.5), (-15.2, 28.8, 1.6), (15.4, 28.4, 1.6), (-9.0, 31.6, 1.8), (9.6, 32.0, 1.7), (-3.4, 31.0, 2.0), (4.6, 31.6, 1.8)))
    was, h.base = h.base, 180
    for m in (-1, 1):
        for a, y0, y1, w in ((176, 25, 5.0, 3.0), (158, 25, 5.6, 3.0), (140, 26, 7.4, 3.0), (122, 27, 12.0, 2.8), (106, 29, 20.4, 2.6)):
            h.put([(a, y0, 1.3), (a - 1, (y0 + y1) / 2 + 1, 1.9), (a - 3, y1 + h.rng.uniform(-0.5, 0.5), 1.5)], w, 1, None, 0.4, m, whorl=False, root=0.95, rows=9)
        h.put([(62, 31, 1.4), (68, 25, 2.0), (71, 18, 1.5), (71, 11.5, 1.0)], 1.9, 1, None, 0.0, m, whorl=False, root=0.8)
        h.put([(86, 31, 1.6), (90, 28.5, 2.1), (92, 26.0, 1.7)], 2.4, 1, None, 0.0, m, whorl=False, root=0.9, rows=9)
    h.base = 190
    for a in range(-168, 181, 24):
        if abs(a) > 50:
            h.put([(a, 41, 1.6), (a * 1.01, 34, 2.8), (a * 1.01, (17.5 if abs(a) > 110 else 25) + 2 * math.sin(a), 2.3)], 3.8, 1, (0.55, 0.05) if a % 48 == 0 else None, 0.6, belly=0.55, tip=1.3, rows=11)
    h.base = was
    h.cap(9.5, 2.2)
    # On top it runs forward, and a little to his right.
    for i, (x, end, dx, w) in enumerate(((0.62, 46, -0.02, 0.026), (-0.64, 45, -0.06, 0.026), (0.42, 34, -0.10, 0.028), (-0.46, 27, -0.08, 0.030), (0.24, 25, -0.12, 0.024), (-0.22, 14, -0.12, 0.028), (0.06, 21, -0.14, 0.022))):
        h.swept([(x * 0.55, 104, 1.0), (x * 0.75, 84, 3.4), (x * 0.95, 60, 4.0), (x * 1.02 + dx, end, 4.0)], w, (0.55, 0.05) if i in (2, 5) else None, 2, root=0.6, belly=0.55, thick=0.35)
    return h


def tied():
    """Drawn back to a cord at the back of his head, from there a tail to between the shoulders; a strand at each temple got away."""
    h = Wig("he-tied", 34, [33, 32, 28, 23, 19.5, 11, 7, 5.4], ground=184)
    h.fringe(188)
    knot = h.skin(180, 25, 4.6)[0]
    for m in (-1, 1):
        for a, y, off, w, light in ((150, 7.5, 1.6, 3.4, 0), (122, 13, 1.8, 3.4, 0), (100, 22.0, 2.2, 3.2, 0), (74, 24.5, 2.6, 3.0, 1), (70, 29.5, 2.8, 3.2, 0)):
            u = h.rng.uniform(-0.5, 0.5)
            h.put([(a, y, 0.5), (a + (180 - a) * 0.3, y + (25 - y) * 0.42 + u, off + 0.6), (a + (180 - a) * 0.7, 25 - (25 - y) * 0.20, off + 1.4), (179, 25, off + 1.8)], w, 2, (0.45, 0.045) if light else None, 0.6, m, whorl=False, root=0.7, belly=0.45, tip=2.4)
    # Over the head, from the hairline back to the cord.
    for x, w, off, light in ((0.88, 0.028, 2.4, None), (-0.88, 0.028, 2.4, None), (0.66, 0.032, 3.2, (0.36, 0.045)), (-0.66, 0.032, 3.2, None), (0.40, 0.034, 3.9, None), (-0.40, 0.034, 3.9, (0.36, 0.045)), (0.13, 0.034, 4.4, (0.38, 0.045)), (-0.14, 0.034, 4.3, None)):
        h.swept([(x, 27 + 13 * abs(x), 0.5), (x * 1.02, 46 + 8 * abs(x), off * 0.9), (x * 0.95, 80, off), (x * 0.75, 120, off), (x * 0.40, 152, off * 0.9), (x * 0.08, 171, 3.0)], w, light, 2, n=22, root=0.7, belly=0.4, tip=0.3, thick=0.36)
    for m, end in ((-1, 9.5), (1, 12.5)):
        h.put([(10.5 * m, 34.0, 0.8), (14.0 * m, 32.0, 3.0), (16.2 * m, 26, 3.0), (16.9 * m, 18, 2.8), (16.0 * m, end, 2.2)], 1.6, 1, None, front=True, whorl=False, root=0.4, belly=0.42)
    # The tail.
    spine = spline([knot, knot + [0, 0.004, -0.035], knot + [0, -0.045, -0.062], knot + [0, -0.130, -0.062], knot + [0, -0.235, -0.050]], 6)
    w = h.chain("tail", spine, stiff=5.0, gravity=0.3, drag=0.5, radius=0.02)
    fine = spline(spine, 24)
    for b, off, long, wd, lines, light in ((0, 0.0, 1.0, 0.030, 2, None), (2.2, 0.013, 0.90, 0.024, 2, (0.30, 0.05)), (4.1, 0.013, 0.94, 0.024, 2, None), (0.0, 0.015, 0.82, 0.022, 1, (0.34, 0.05)), (3.14, 0.015, 0.86, 0.022, 2, (0.30, 0.05))):
        s = np.linspace(0, long, 24)
        way = np.stack([np.interp(s, np.linspace(0, 1, 24), fine[:, j]) for j in range(3)], 1)
        side = np.array([1.0, 0, 0])
        back = unit(np.cross(unit(np.gradient(way, axis=0)), side))
        swell = off * np.interp(s, [0, 0.12, 0.5, 1], [0.3, 0.9, 1.2, 1.0])
        way = way + (side * math.sin(b) - back * math.cos(b)) * swell[:, None]
        h.skins = [h.painted(2.8, lines, light, 0.8)]
        h.blade(way, wd, raw=True, up=spline(-back + [0, 0.05, 0], 24), weights=w, root=0.5, belly=0.42, tip=0.02, thick=0.6, cup=0.2, fine=1.6, n=24, straight=(0, 1), sides=9)
    cord(h, knot + [0, 0.001, -0.004], unit(np.array([0, 0.1, -1.0])))
    return h


def cord(h, at, t, r=0.0175, turns=3, colour=(1, 200), weights="head"):
    """A cord wound round a tail, in the colour of his trim. That changes with somebody's work: a person with clothes of their own names a `colour`."""
    paint = h.part.atlas.patch(60, 60).fill(colour)
    a = np.linspace(0, TAU, 13)[:-1]
    u1 = unit(np.cross(t, [0, 1.0, 0.01]))
    u2 = np.cross(u1, t)
    for k in range(turns):
        h.part.tube(at + t * (0.008 * k) + np.cos(a)[:, None] * u1 * r + np.sin(a)[:, None] * u2 * r, 0.0048, paint, weights, loop=True, up=t, sides=6)


def long():
    """To the shoulders, from a parting a little beside the middle; tucked behind one ear."""
    h = Wig("he-long", 35, [33, 30, 27, 22, 15, 7, 4.6, 3.4], ground=172)
    h.fringe(186)
    h.base = 174
    for a, end, w in ((180, -7, 4.6), (152, -6.4, 4.4), (-152, -7.4, 4.4), (126, -5, 4.0), (-126, -5.6, 4.0)):
        h.put([(a, 41, 1.6), (a, 30, 3.4), (a, 16, 4.0), (a * 0.99, 4, 5.4), (a * 0.98, end, 6.4)], w, 1, None, 0.6, belly=0.6, tip=1.6, rows=18)
    h.base = 197
    for a, end, w, light, o in ((178, -10.5, 4.0, 0, 0.8), (158, -6.0, 4.0, 1, 1.6), (-160, -8.0, 4.0, 0, 1.8), (136, -9.6, 3.8, 0, 1.2), (-138, -5.4, 4.0, 1, 2.0), (112, -5.0, 3.6, 1, 1.8), (-114, -8.6, 3.8, 0, 1.4)):
        u = h.rng.uniform(-1.5, 1.5)
        h.put([(a * 0.96, 41, 1.8), (a, 33, 3.4 + o), (a + u, 20, 4.2 + o), (a, 5, 4.6 + o), (a * 0.98 - u, end, 9.4 + o)], w, 2, (0.40, 0.045) if light else None, 0.8, belly=0.6, tip=1.5, rows=20)
    # On his right it falls before the ear, on his left it goes behind it.
    h.put([(-62, 40, 1.8), (-74, 33, 4.4), (-82, 24, 5.4), (-84, 12, 5.4), (-80, 1, 5.4), (-74, -6.5, 6.0)], 3.0, 2, (0.42, 0.045), 0.7, belly=0.5, rows=20)
    h.put([(-52, 40, 1.8), (-61, 33, 4.6), (-68, 25, 5.4), (-72, 15, 5.2), (-69, 5.0, 4.6)], 2.0, 1, None, belly=0.45)
    h.put([(50, 40, 1.8), (66, 35, 4.4), (86, 30.5, 5.0), (106, 24, 5.8), (116, 12, 6.4), (112, -4.0, 7.6)], 2.8, 2, (0.36, 0.045), 0.7, belly=0.5, rows=20)
    h.put([(52, 34, 1.2), (60, 30, 3.0), (68, 25, 3.0), (70.5, 17, 2.4)], 1.5, 1, None, 0.0, whorl=False, root=0.6)
    h.cap()
    for path, w, lines, light in [
        ([(4, 41, 1.8), (-2.4, 37.6, 4.2), (-9.4, 32.6, 5.0), (-14.6, 26.0, 4.8), (-17.4, 18.0, 4.4), (-18.0, 9.5, 4.0)], 3.0, 2, (0.38, 0.045)),
        ([(4, 41, 1.8), (0.0, 37.0, 4.2), (-6.0, 32.0, 4.8), (-11.6, 26.6, 4.4), (-15.4, 20.4, 3.8)], 2.2, 1, None),
        ([(6, 41, 1.8), (10.4, 37.4, 4.4), (14.8, 32.0, 5.0), (17.4, 25.6, 4.8), (18.4, 17.4, 4.2)], 2.9, 2, (0.40, 0.045)),
        ([(6, 41, 1.8), (8.6, 37.2, 4.3), (12.0, 32.0, 4.9), (14.6, 26.6, 4.4), (15.4, 21.0, 3.6)], 2.8, 2, (0.42, 0.045)),
        ([(5, 41, 1.8), (6.6, 36.8, 4.1), (8.6, 32.4, 4.4), (11.0, 28.4, 3.6)], 2.0, 1, None),
        ([(4, 41, 1.8), (2.2, 36.8, 4.1), (-1.6, 32.4, 4.4), (-5.6, 28.8, 3.6)], 2.1, 1, None),
    ]:
        h.put(path, w, lines, light, front=True)
    return h




# --- for women ---------------------------------------------------------------------------------------------------------------


def loose():
    """Long and loose, in broad soft locks over the shoulders; a parting beside the middle, a long lock before each ear."""
    h = Wig("she-loose", 41, [32, 30, 27, 22, 15, 7, 4.6, 3.4], ground=174)
    h.fringe(186)
    # It lies on the back, which is flat, and not round the body: at its sides it would go through every collar and cape.
    # A set with a cape moves the bone it hangs on back (`under_hair` in outfits.py).
    h.bones["nape"] = ("chest", outfits.NAPE)
    back = lambda y: np.interp(y, [1.08, 1.20, 1.30, 1.37, 1.40, 1.43], [-0.160, -0.163, -0.160, -0.154, -0.150, -0.138])
    # Each joint is softer than the one above, so that it leaves the neck in a bow when somebody runs.
    spring = dict(stiff=[18.0, 14.0, 12.0, 10.0, 10.0], gravity=0.2, drag=0.5, radius=0.02)
    chains = {}
    for i, a in enumerate((128, 180, 232)):
        top = h.skin(a, 19, 5.0)[0]
        chains[a] = h.chain(f"back{i}", np.stack([top, *[np.array([(180 - a) / 72 * 0.120, y, back(y) - 0.008]) for y in (1.43, 1.36, 1.29, 1.21, 1.12)]]), rest=1, over="nape", **spring)

    def fall(a, end, wide, lines, light, off, base):
        h.base = base
        x = (180 - a) / 72
        # The locks on top stand off further down and end higher: from the side its end is a few tips and not one needle.
        low = [np.array([x * r, y, back(y) - off * U * k + 0.010 * x * x]) for y, r, k in ((1.42, 0.112, 0.6), (1.36, 0.120, 0.9), (1.30, 0.126, 1.7), (0.5 * (1.30 + end), 0.126, 2.8), (end, 0.098, 4.0))]
        up3 = 360 - (360 - a) * 0.94 if a > 180 else a * 0.94
        way = np.stack([h.skin(up3, 41, 1.6 + 0.3 * off)[0], *(h.skin(a, y, o + off)[0] for y, o in ((35, 2.6), (26, 3.6), (15, 4.2), (6, 5.6))), *low])
        # At the sides it starts on its way behind the shoulder beside the jaw already, or it would lie on it as on a shelf.
        way[3:5, 2] -= np.array([0.010, 0.030]) * x * x
        for _ in range(3):
            way[4:-1] = 0.5 * way[4:-1] + 0.25 * (way[3:-2] + way[5:])
        out = unit(way * [1, 0, 1] + [0, 0, 0.02])
        out[0] = unit(out[0] + [0, 1.6, 0])
        out[5:] = unit(out[5:] * [0.4, 1, 1])
        h.skins = [h.painted(wide / 0.0085, lines, light, 0.8)]
        near = min(chains, key=lambda k: abs(k - a))
        h.blade(way, wide, raw=True, up=spline(out, 40), weights=chains[near], n=36, root=0.62, belly=0.62, tip=0.03, thick=0.32, cup=0.22, fine=2.0, straight=(0, 1), sides=8)

    for a, end in ((118, 1.215), (142, 1.16), (166, 1.09), (194, 1.10), (218, 1.155), (242, 1.21)):
        fall(a, end, 0.044, 1, None, 0.0, 172)
    for a, end, light, off in ((108, 1.225, (0.24, 0.03), 0.8), (132, 1.195, None, 1.4), (156, 1.105, (0.27, 0.03), 0.6), (180, 1.150, None, 1.6), (204, 1.125, (0.26, 0.03), 0.8), (228, 1.205, None, 1.3), (251, 1.215, (0.24, 0.03), 0.9)):
        fall(a, end, 0.042, 2, light, off, 198)
    h.base = 198
    h.cap()
    parted(h)
    for m in (-1, 1):
        d = 0.0 if m < 0 else 1.8
        h.put([(42, 38, 1.8), (51, 33.5, 4.2), (60, 28, 4.8), (67, 22, 4.6), (71, 15.4 + d, 4.0), (67, 10.6 + d, 3.2)], 2.0, 1, None, 0.6, m, belly=0.45, whorl=False)
        h.put([(64, 38, 1.8), (72, 32, 4.2), (78, 25, 4.8), (82, 16, 5.0), (81, 7, 5.0), (76, -1 + d, 5.0), (70, -6.5 + d, 6.0)], 2.4, 2, (0.34, 0.045), 0.6, m, belly=0.42, rows=20, whorl=False)
    return h


def parted(h):
    """A fringe from a parting over her left eye: long to her right, soft ends beside the eyes."""
    for path, wide, lines, light in [
        ([(5, 41, 1.7), (-1.5, 37.4, 3.6), (-8.4, 32.4, 4.6), (-13.8, 26.4, 4.6), (-16.8, 19.6, 4.2), (-17.4, 13.6, 3.7)], 3.0, 2, (0.40, 0.05)),
        ([(5, 41, 1.7), (0.6, 37.0, 3.7), (-5.4, 31.8, 4.6), (-10.8, 26.6, 4.3), (-14.4, 21.0, 3.6)], 2.8, 2, (0.44, 0.05)),
        ([(6, 41, 1.7), (3.0, 36.6, 3.7), (-1.4, 31.6, 4.5), (-6.2, 27.0, 4.0), (-10.0, 23.2, 3.2)], 2.4, 1, None),
        ([(6, 41, 1.6), (4.8, 36.4, 3.5), (2.0, 31.6, 4.1), (-1.8, 27.8, 3.6), (-5.0, 25.4, 2.8)], 1.6, 1, None),
        ([(8, 41, 1.7), (11.6, 36.8, 3.8), (14.6, 31.0, 4.6), (16.8, 25.0, 4.5), (17.4, 17.6, 3.9), (17.0, 12.4, 3.4)], 2.9, 2, (0.40, 0.05)),
        ([(7, 41, 1.7), (9.4, 36.4, 3.7), (12.4, 31.0, 4.4), (14.8, 26.0, 4.0), (15.6, 21.4, 3.3)], 2.1, 1, None),
        ([(7, 41, 1.6), (7.4, 36.2, 3.4), (9.0, 31.2, 3.9), (11.6, 27.4, 3.2)], 1.3, 1, None),
    ]:
        h.put(path, wide, lines, light, front=True)


def straight(h):
    """A full fringe just over the eyes in a few broad pieces, the outer ones longer; between two of them it is open over her left brow."""
    for path, w, lines, light in [
        ([(5, 41, 1.8), (9.6, 37.2, 4.4), (14.2, 31.6, 4.8), (17.0, 25.0, 4.4), (17.4, 15.4, 3.6)], 3.1, 2, (0.42, 0.05)),
        ([(-6, 41, 1.8), (-11.0, 37.2, 4.4), (-15.0, 31.6, 4.8), (-17.2, 25.0, 4.4), (-17.4, 14.6, 3.6)], 3.2, 2, None),
        ([(4, 41, 1.8), (8.2, 37.0, 4.6), (12.0, 31.6, 4.8), (14.0, 25.8, 4.2), (13.4, 19.0, 3.2)], 3.1, 1, None),
        ([(-4, 41, 1.8), (-8.0, 37.0, 4.6), (-12.0, 31.8, 5.0), (-13.8, 26.0, 4.4), (-13.0, 18.6, 3.3)], 3.3, 2, (0.46, 0.05)),
        ([(2, 41, 1.8), (4.8, 37.0, 4.6), (7.4, 31.8, 4.6), (8.4, 26.4, 3.9), (7.0, 20.2, 3.0)], 3.0, 1, None),
        ([(-2, 41, 1.8), (-4.0, 37.2, 4.8), (-6.8, 32.0, 5.0), (-8.0, 26.4, 4.3), (-7.4, 19.4, 3.2)], 3.3, 2, (0.47, 0.05)),
        ([(0, 41, 1.8), (-0.4, 37.4, 4.8), (-1.6, 32.0, 4.9), (-2.4, 26.6, 4.1), (-1.4, 19.8, 3.1)], 3.0, 2, None),
        ([(1, 41, 1.8), (2.0, 37.4, 4.9), (2.8, 32.0, 5.0), (2.8, 27.0, 4.2), (3.6, 21.4, 3.0)], 2.2, 1, None),
    ]:
        h.put(path, w, lines, light, 0.7, front=True, tip=1.7, belly=0.55)


def bob():
    """To the chin, shorter at the nape, in two layers; two locks behind turn outwards. On her right it falls before the ear, on her left she
    keeps it behind it; a full fringe in long pieces, with the brow between them."""
    h = Wig("she-bob", 42, [32, 30, 27.5, 28, 28.5, 18, 6.0, 5.0], ground=174)
    # The lower layer: one surface, longer towards the face.
    h.base = 172
    h.fall((126, 144, 162, 180, 199, 218, 234), (6.4, 5.0, 4.8, 5.0, 5.2, 6.6), off=((-1, 2.4), (4, 3.8), (10, 4.4), (20, 3.8), (33, 2.8), (42, 2.4)), swell=1.3, flat=1.6, front=36.0, lights=())
    # From the front its hem shows beside the neck: there it ends in points.
    for a, end, w, m in ((133, 0.6, 2.0, 1), (147, 2.4, 2.2, 1), (112, 0.4, 2.4, -1), (127, 2.2, 2.2, -1), (145, 1.4, 2.2, -1)):
        h.put([(a, 26, 1.8), (a + 1, 18, 3.4), (a, 10, 4.4), (a - 5, end, 3.6)], w, 1, None, 0.5, m, whorl=False, root=0.8, belly=0.5, tip=1.2, rows=11)
    # The upper one, from the crown: broad locks that end apart, each at its own height, and turn in.
    h.base = 200
    for a, end, w, light, o, out in ((-176, 12.4, 4.2, 1, 0.0, 6.2), (-148, 8.0, 4.4, 0, 0.8, 5.6), (158, 8.8, 3.8, 0, 0.7, 5.4), (-122, 11.6, 4.0, 1, 0.6, 7.4), (138, 12.2, 3.4, 1, 0.5, 6.8)):
        h.put([(a * 0.97, 41, 1.8), (a, 34, 3.4 + o), (a * 1.01, 25, 4.8 + o), (a * 1.02, 17.5, 5.6 + o), (a * 0.97, end, out)], w, 2, (0.42, 0.045) if light else None, 0.9, belly=0.52, tip=1.35, rows=20)
    # Two that turn outwards: from behind, where the game looks from, the outline would be a ball without them. Below each lie two shorter
    # ones that turn out less, or from the front it hangs beside the neck without a root.
    for a, end, w, out, m in ((144, 10.4, 3.2, 13.0, 1), (140, 9.0, 3.4, 14.0, -1)):
        for da, y, o, wide in ((-8, 8.6, 8.0, 2.8), (9, 7.4, 8.8, 2.8), (0, 9.4, 10.4, 3.0)):
            h.put([(a + da, 27, 2.6), (a + da + 1, 18, 4.6), (a + da - 1, 12.6, 5.8), (a + da - 7, y, o)], wide, 1, None, 0.6, m, whorl=False, root=0.9, belly=0.62, tip=1.3, rows=12)
        h.put([(a, 40, 1.8), (a + 2, 33, 4.2), (a + 3, 25, 6.0), (a + 2, 17.5, 7.0), (a - 3, 12.4, 8.6), (a - 12, end, out)], w, 2, None, 0.8, m, belly=0.62, tip=1.3, rows=20)
    # Her right: before the ear and over it, longest beside the chin.
    h.put([(-76, 41, 1.8), (-90, 33, 4.4), (-98, 23, 5.8), (-101, 14, 6.4), (-96, 5.4, 6.2)], 3.5, 2, (0.42, 0.045), 0.9, belly=0.52, tip=1.4, rows=20)
    h.put([(-58, 41, 1.8), (-69, 33, 4.6), (-77, 23, 5.8), (-81, 12, 6.0), (-77, 3.0, 5.2), (-68, -3.0, 4.2)], 2.6, 2, (0.40, 0.045), 0.9, belly=0.52, tip=1.3, rows=20)
    h.put([(-50, 40, 1.8), (-60, 33, 4.6), (-66, 24, 5.2), (-69, 14, 4.8), (-63, 5.4, 3.8)], 1.5, 1, None, 0.5, belly=0.48, tip=1.2)
    # Over that ear it is combed back flat.
    for path, w, lines in (([(54, 28.0, 1.0), (70, 26.8, 2.0), (90, 26.2, 2.6), (112, 20.5, 3.6), (120, 12, 3.6)], 2.6, 2), ([(54, 31.5, 1.2), (70, 30.6, 2.8), (92, 29.6, 3.6), (116, 24.0, 4.4), (124, 15, 4.6)], 2.7, 1)):
        h.put(path, w, lines, None, 0.6, whorl=False, root=0.55, belly=0.45, tip=1.4)
    h.put([(120, 41, 1.8), (124, 35, 3.6), (131, 28, 4.8), (136, 20, 5.4), (134, 12, 5.4)], 3.2, 1, None, 0.6, belly=0.5, tip=1.6, rows=16)
    # A few strands over the top of the ear, or the hair ends above it in a straight edge.
    for path, w in (([(58, 29.5, 1.6), (71, 27.0, 2.8), (85, 24.6, 4.4), (97, 20.6, 5.6), (103, 15.4, 4.6)], 1.15), ([(64, 30.5, 2.2), (80, 28.4, 3.4), (96, 25.2, 5.2), (109, 19.0, 6.0), (113, 12.0, 5.2)], 1.5), ([(56, 27.5, 1.2), (66, 25.0, 2.2), (75, 22.6, 2.4), (80, 19.6, 1.6)], 0.9)):
        h.put(path, w, 1, None, 0.3, whorl=False, root=0.5, belly=0.42, tip=1.1)
    # Her left: over the ear and down behind it, and one strand that never stays there.
    h.put([(50, 40, 1.8), (65, 35.6, 4.2), (86, 32.4, 4.6), (108, 27.4, 5.6), (122, 18, 6.6), (122, 7, 6.2), (114, 0.4, 5.2)], 2.8, 2, (0.34, 0.045), 0.7, belly=0.55, tip=1.6, rows=22)
    h.put([(74, 41, 1.8), (90, 36, 3.6), (108, 30, 4.4), (122, 21, 4.8), (124, 10, 4.2)], 2.8, 1, None, 0.6, belly=0.5, tip=1.6, rows=16)
    h.put([(98, 41, 1.8), (110, 34.5, 4.4), (122, 27, 5.6), (130, 17, 6.2), (128, 7.4, 6.0)], 2.9, 2, (0.44, 0.045), 0.9, belly=0.5, tip=1.4, rows=20)
    h.put([(50, 35, 1.4), (59, 30.5, 3.6), (67, 24, 3.8), (71, 15, 3.8), (66, 5.6, 3.2)], 1.5, 1, None, 0.4, whorl=False, root=0.6, belly=0.45)
    h.cap()
    straight(h)
    return h


def high():
    """A high tail that swings, tied with a ribbon; the fringe swept to one side, a long strand before each ear."""
    h = Wig("she-high", 43, [33, 31.5, 28, 23, 19.5, 11, 7, 5.4], ground=184)
    knot = h.skin(180, 35, 4.8)[0]
    for m in (-1, 1):
        for a, y, off, w, light in ((172, 6.0, 1.6, 3.2, 0), (148, 7.5, 1.7, 3.4, 1), (122, 13, 1.9, 3.4, 0), (100, 22.0, 2.3, 3.2, 1), (76, 25, 2.7, 3.2, 0), (66, 30, 2.9, 3.2, 0)):
            u = h.rng.uniform(-0.4, 0.4)
            h.put([(a, y, 0.5), (a + (180 - a) * 0.25, y + (35 - y) * 0.45 + u, off + 0.6), (a + (180 - a) * 0.62, 35 - (35 - y) * 0.18, off + 1.3), (179, 35, off + 1.6)], w, 2, (0.45, 0.045) if light else None, 0.6, m, whorl=False, root=0.7, belly=0.45, tip=2.4)
    for x, w, off, light in ((0.80, 0.030, 2.8, None), (-0.80, 0.030, 2.8, None), (0.52, 0.034, 3.4, (0.36, 0.045)), (-0.52, 0.034, 3.4, None), (0.24, 0.034, 3.8, None), (-0.24, 0.034, 3.8, (0.36, 0.045)), (0.0, 0.032, 4.0, None)):
        h.swept([(x, 30 + 12 * abs(x), 0.5), (x * 1.02, 50 + 8 * abs(x), off * 0.9), (x * 0.9, 82, off), (x * 0.55, 116, off), (x * 0.10, 139, 3.4)], w, light, 2, n=20, root=0.7, belly=0.4, tip=0.3, thick=0.36)
    parted(h)
    for m in (-1, 1):
        d = 0.0 if m < 0 else 1.6
        h.put([(60, 34, 1.4), (69, 30, 3.8), (75, 23, 4.2), (78, 14, 4.2), (76, 5, 4.2), (71, -1.5 + d, 4.6)], 1.8, 2, (0.34, 0.045), 0.6, m, belly=0.42, rows=18, whorl=False)
    tail(h, knot, [[0, 0.018, -0.040], [0, -0.030, -0.085], [0, -0.140, -0.092], [0, -0.270, -0.070], [0, -0.370, -0.058]], 0.036, 0.020)
    cord(h, knot + [0, 0.004, -0.006], unit(np.array([0, 0.35, -1.0])), 0.019)
    return h


def tail(h, knot, bends, wide, swell):
    """A tail that hangs from `knot` through `bends` and swings."""
    spine = spline([knot, *(knot + np.array(b) for b in bends)], 7)
    w = h.chain("tail", spine, stiff=4.6, gravity=0.3, drag=0.5, radius=0.02)
    fine = spline(spine, 28)
    for b, off, long, wd, lines, light in ((0, 0.0, 1.0, 1.0, 2, None), (2.2, 0.75, 0.90, 0.80, 2, (0.30, 0.05)), (4.1, 0.75, 0.95, 0.80, 2, None), (0.0, 0.85, 0.80, 0.72, 1, (0.34, 0.05)), (3.14, 0.9, 0.86, 0.76, 2, (0.30, 0.05)), (1.3, 0.8, 0.72, 0.6, 1, None), (5.0, 0.8, 0.76, 0.6, 1, None)):
        s = np.linspace(0, long, 28)
        way = np.stack([np.interp(s, np.linspace(0, 1, 28), fine[:, j]) for j in range(3)], 1)
        side = np.array([1.0, 0, 0])
        back = unit(np.cross(unit(np.gradient(way, axis=0)), side))
        out = swell * off * np.interp(s, [0, 0.12, 0.5, 1], [0.3, 0.9, 1.3, 1.0])
        way = way + (side * math.sin(b) - back * math.cos(b)) * out[:, None]
        h.skins = [h.painted(3.0, lines, light, 0.8)]
        h.blade(way, wide * wd, raw=True, up=spline(-back + [0, 0.05, 0], 28), weights=w, root=0.5, belly=0.45, tip=0.02, thick=0.6, cup=0.2, fine=1.7, n=28, straight=(0, 1), sides=9)


def pixie():
    """Short and light: close at the nape, longer towards the face, brushed over from one side; the ears are free."""
    h = Wig("she-pixie", 44, SHORT, ground=172)
    h.nape(((174, 4.0, 2.4), (156, 4.6, 2.4), (138, 6.2, 2.4), (120, 9.8, 2.3), (108, 19.8, 2.0)), before=9.5)
    for a, end, off, w, light in ((-170, 12, 3.8, 3.8, 0), (168, 12.5, 4.0, 3.8, 1), (-146, 13.5, 4.2, 3.8, 1), (144, 13, 4.2, 3.8, 0), (-122, 18.5, 4.8, 3.6, 0), (120, 18, 4.8, 3.8, 1), (-96, 21.5, 5.0, 3.2, 1), (97, 21.0, 5.0, 3.2, 0)):
        h.put([(a * 0.94, 41, 2.0), (a, 36, 4.0), (a * 1.01, (35 + end) / 2, 4.6), (a * 0.95, end, off)], w, 2, (0.42, 0.05) if light else None, belly=0.52, tip=1.3)
    h.cap()
    for path, w, lines, light in [
        ([(9, 41, 2.0), (14.0, 36.6, 4.4), (17.2, 30, 4.4), (18.0, 23, 3.8), (17.2, 15.0, 3.0)], 2.7, 1, None),
        ([(4, 41, 2.0), (-6.0, 38.0, 4.8), (-14.0, 32.0, 5.0), (-17.8, 24.0, 4.6), (-17.8, 13.0, 3.6)], 3.0, 2, (0.42, 0.05)),
        ([(5, 41, 2.0), (-2.4, 38.0, 5.0), (-9.8, 32.0, 5.0), (-14.6, 25.4, 4.4), (-16.0, 18.0, 3.5)], 2.9, 1, None),
        ([(6, 41, 2.0), (1.6, 37.8, 5.0), (-4.8, 32.0, 4.9), (-9.8, 26.6, 4.2), (-12.6, 21.4, 3.3)], 2.9, 2, (0.46, 0.05)),
        ([(7, 41, 2.0), (5.4, 37.6, 4.9), (0.6, 32.0, 4.7), (-4.2, 27.4, 3.9), (-7.0, 23.6, 3.0)], 2.5, 1, None),
        ([(8, 41, 2.0), (9.8, 37.2, 4.6), (11.0, 31.8, 4.5), (11.4, 27.0, 3.7), (10.0, 23.0, 2.9)], 2.2, 2, (0.46, 0.05)),
    ]:
        h.put(path, w, lines, light, front=True, tip=1.2)
    for m in (-1, 1):
        h.put([(58, 33, 1.6), (67, 28, 3.6), (72, 21, 3.6), (73, 13, 3.0), (69, 7.5, 2.2)], 1.7, 1, None, 0.0, m, whorl=False, root=0.6)
    return h


WIGS = {
    "he-tousled": tousled, "he-swept": swept, "he-cropped": cropped, "he-tied": tied, "he-long": long,
    "she-loose": loose, "she-bob": bob, "she-high": high, "she-pixie": pixie,
}
