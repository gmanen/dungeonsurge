"""A head of a few clean planes, as animators draw one, given by its outlines: what is seen from the front, from the side and
from behind. The shared head (`head_point` in body.py) with all that is painted on it is laid onto such a head point by point.

Heights and widths are in units of `U`; a head is 42 of them high, counted from the chin."""

from functools import lru_cache

import numpy as np

from body import CHIN, HEAD_Z, head_point
from mesh import curve, smooth

U = 0.00564
TALL = 42.0
EAR = 0.0044  # where the middle of these heads lies, ahead of the body's

# Where the line of the mouth and the tip of the nose lie on the shared head. On these: `Planes.marks`.
MARKS = [0.0, 0.0376, 0.0670, 0.2370]


round_ = round


class Planes:
    """
    `out`: half the width from the front by the height, the measure that decides about a face: a small chin, and from there to the
    cheeks a line that hardly bends outwards. `front`, `back`: how far the middle line lies ahead and behind. `mouth`, `nose`:
    their heights; everything above the nose moves with it, so a grown face has both a little higher. `round`: how round the jaw is
    seen from below, 2 an ellipse, less a wedge. `bridge`: 0 a child's nose, a small tip on a face without a bridge; 1 a straight one from the brow.
    `tip`: how far it stands out. `cheek`: between which heights the flat planes of the eyes run out below; lower, the cheek is flat too.
    `nosed`: a nose of its own instead, how far it stands out by the height; `breadth`: how broad that is. `free`: the skin of the jaw
    follows this head beside the neck too; without it a narrow jaw keeps the shared head's width there, and shows a ledge beside the chin.

    From three quarters the edge from cheek to chin must not fall in, or a young face gets jowls. That needs width between the chin and the
    corner of the mouth (`out` at 2 to 6), as much ahead there (`front` 13.85 at 3.6), and a section that is not too pointed (`round` 1.9).
    A jaw that climbs well to the ear (`rise` 3) allows a small chin besides; one that is filled out all over gets heavy.
    """

    def __init__(self, out, front, back, mouth=7.0, nose=12.2, round=1.78, crown=2.75, rise=1.6, bridge=0.0, tip=1.0, cheek=(9.5, 13.5), nosed=None, breadth=1.15, free=False):
        self.out = np.array(out, float)
        self.front, self.back = (curve(*zip(*q)) for q in (front, back))
        self.marks = [0.0, round_(mouth * U, 4), round_((nose + 0.3) * U, 4), 0.2368]
        straight = np.array([0, -0.12, -0.38, -0.20, 0, -0.10, 0.20, 0.30, 0.12]) * bridge
        self.nose = curve([nose - 3.6, nose - 2.4, nose - 1.2, nose - 0.2, nose + 0.3, nose + 0.9, nose + 2.0, nose + 3.2, nose + 4.8 + 2.4 * bridge], (np.array([0, 0.35, 1.05, 2.05, 2.3, 1.95, 1.05, 0.5, 0]) + straight * (np.arange(9) < 8)) * tip)
        if nosed:
            self.nose = curve(*zip(*nosed))
        self.lips = curve([mouth - 4.0, mouth - 2.6, mouth - 1.2, mouth - 0.1, mouth + 1.0, mouth + 2.2, mouth + 3.6, mouth + 5.0], [0, 0.18, 0.55, 0.42, 0.92, 0.82, 0.55, 0])
        self.spans = (*((nosed[0][0], nosed[-1][0]) if nosed else (nose - 3.6, nose + 4.8 + 2.4 * bridge)), mouth - 4.0, mouth + 5.0)
        self.breadth, self.free = breadth, free
        self.round, self.crown, self.rise, self.cheek = round, crown, rise, cheek
        self.wide = self.out[:, 1].copy()
        self._fit()
        self._tables()

    def _shape(self, a, h, plain=False):
        a, h = np.broadcast_arrays(np.asarray(a, float), np.asarray(h, float))
        c, s = np.cos(a), np.sin(a)
        e = 2 / (self.round + (self.crown - self.round) * smooth(4, 11.5, h))
        x = np.sign(s) * np.abs(s) ** e * self.half(h.ravel()).reshape(h.shape)
        ahead, behind = self.front(h.ravel()).reshape(h.shape), self.back(h.ravel()).reshape(h.shape)
        z = np.sign(c) * np.abs(c) ** e * np.where(c > 0, ahead, behind)
        if not plain:
            n0, n1, m0, m1 = self.spans
            bump = lambda f, lo, hi, w: f(np.clip(h, lo, hi).ravel()).reshape(h.shape) * np.exp(-((x / w) ** 2))
            z = z + smooth(0.3, 0.8, c) * (bump(self.nose, n0, n1, self.breadth) + bump(self.lips, m0, m1, 2.3))
            # The eyes sit on two flat planes that run back from the bridge of the nose; the cheek below them stands forward again.
            # Above the brow they turn into the round of the forehead little by little, up into the hair: ended sooner, the forehead
            # would hang over the eyes like a shelf, and from the side the line would break above the nose.
            flat = 12.7 - 0.50 * np.sqrt(np.maximum(np.abs(x) - 1.2, 0) ** 2 + 0.4)
            flat = flat + 0.11 * np.maximum(h - 20, 0)
            k = smooth(*self.cheek, h) * smooth(41, 25, h) * smooth(0.05, 0.35, c) * smooth(0.3, 5.0, np.abs(x))
            z = z - k * 0.35 * np.logaddexp(0, (z - flat) / 0.35)
        # The jaw climbs from the chin to the ear.
        return np.stack([x, h + (0 if plain else self.rise) * smooth(0.75, -0.1, c) * smooth(14, 0, h), z], -1)

    def _fit(self):
        """The widest point at each height, wherever round the head it lies, comes to where the outline has it."""
        low = self.out[:, 0] <= 14
        steps = np.diff(self.out[low, 0], prepend=-0.3)
        aa, hh = np.meshgrid(np.linspace(0, np.pi, 140), np.linspace(0, TALL, 420))
        for _ in range(24):
            self.half = curve(self.out[:, 0], self.wide)
            q = self._shape(aa, hh)
            now = np.array([q[..., 0][np.abs(q[..., 1] - h) < 0.16].max(initial=0) for h in self.out[:, 0]])
            k = np.clip(np.where(now > 0, self.out[:, 1] / np.maximum(now, 0.1), 1), 0.6, 1.5)
            g = 1 + 0.6 * (k - 1)
            g[1:-1] = 0.25 * g[:-2] + 0.5 * g[1:-1] + 0.25 * g[2:]  # neighbours agree, or the jaw gets dents
            self.wide = self.wide * np.where(self.out[:, 0] <= 12, g, k)
            self.wide[low] = np.cumsum(np.maximum(np.diff(self.wide[low], prepend=0) / steps, 0.02) * steps)
        self.half = curve(self.out[:, 0], self.wide)

    def surface(self, a, h, plain=False):
        """The skin at angle `a` (0 ahead) and `h` metres over the chin. `plain`: without nose, lips and jaw, for the hair."""
        q = self._shape(a, np.clip(np.asarray(h, float) / U, 0, TALL), plain) * U
        return q + [0, CHIN, EAR]

    def _tables(self):
        """For every angle on the shared head the angle here: as far beside the middle where the face is painted, evenly from there on."""
        self.hs = np.linspace(0, 0.237, 238)
        self.angles = np.linspace(0, np.pi, 361)
        aa, hh = np.meshgrid(self.angles, self.hs)
        old = head_point(aa, hh)
        new = self.surface(aa, np.interp(hh, MARKS, self.marks))
        self.turn = np.empty(aa.shape)
        quarter = 181
        for i in range(len(self.hs)):
            x, y = (np.maximum.accumulate(q[i, :quarter, 0]) + np.arange(quarter) * 1e-9 for q in (old, new))
            last = np.searchsorted(x, 0.74 * min(x[-1], y[-1]))
            last = min(max(last, 1), quarter - 40)
            t = np.interp(x[: last + 1], y, self.angles[:quarter])
            self.turn[i, : last + 1] = t
            self.turn[i, last:quarter] = np.interp(self.angles[last:quarter], [self.angles[last], np.pi / 2], [t[-1], np.pi / 2])
            self.turn[i, quarter:] = self.angles[quarter:]

    def bend(self, p):
        """Moves points of the shared head, of its face and its ears onto this one. What lies deep inside, the neck and the bones, stays."""
        p = np.asarray(p, float) * 1.0
        flat = p.reshape(-1, 3)
        for k in np.array_split(np.arange(len(flat)), max(1, len(flat) // 800)):
            flat[k] = self._bend(flat[k])
        return flat.reshape(p.shape)

    def _bend(self, p):
        h = p[:, 1] - CHIN
        on = np.clip(h, 0.0, 0.2369)
        # The nearest place on the shared head's section at that height.
        a = np.linspace(-np.pi, np.pi, 721)
        ring = head_point(a[None], on[:, None])[..., [0, 2]]
        at = p[:, None, [0, 2]]
        d = np.diff(ring, axis=1)
        t = np.clip(((at - ring[:, :-1]) * d).sum(-1) / np.maximum((d * d).sum(-1), 1e-12), 0, 1)
        near = ring[:, :-1] + d * t[..., None]
        far = ((at - near) ** 2).sum(-1)
        i = far.argmin(1)
        r = np.arange(len(p))
        angle = a[i] + t[r, i] * (a[1] - a[0])
        away = p[:, [0, 2]] - near[r, i]
        out = np.stack([d[r, i, 1], -d[r, i, 0]], 1) * -1.0
        off = np.sqrt(far[r, i]) * np.sign((away * out).sum(1))
        # The same place on this head.
        row = np.clip(on / self.hs[1], 0, len(self.hs) - 1.001)
        col = np.abs(angle) / np.pi * 360
        j, c = row.astype(int), np.minimum(col.astype(int), 359)
        u, v = row - j, col - c
        turned = (self.turn[j, c] * (1 - v) + self.turn[j, c + 1] * v) * (1 - u) + (self.turn[j + 1, c] * (1 - v) + self.turn[j + 1, c + 1] * v) * u
        turned = turned * np.where(angle < 0, -1, 1)
        high = np.interp(on, MARKS, self.marks)
        q, n = self.surface(turned, high), self.normal(turned, high)
        q = q + n * off[:, None]
        q[:, 1] += h - on
        neck = smooth(0.052, 0.046, np.hypot(p[:, 0], p[:, 2] + 0.018)) * smooth(0.080, 0.070, h)
        if self.free:
            neck = neck * (np.abs(off) > 2e-4)
        stays = np.maximum(np.maximum(smooth(-0.012, -0.022, off), smooth(-0.002, -0.012, h)), neck)[:, None]
        return q * (1 - stays) + p * stays

    def normal(self, a, h, plain=False):
        """Which way the skin faces."""
        d, e = 1e-3, 0.02 * U
        h = np.clip(np.asarray(h, float), 0.3 * U, (TALL - 0.1) * U)
        f = lambda da, dh: self.surface(np.asarray(a) + da, h + dh, plain)
        n = np.cross(f(d, 0) - f(-d, 0), f(0, e) - f(0, -e))
        return n / np.maximum(np.linalg.norm(n, axis=-1), 1e-15)[..., None]


# The one head of a young person so far: a broad skull, a face that is short under the eyes.
FRONT = [(0, 10.9), (0.4, 12.2), (1.0, 12.9), (2.0, 13.4), (3.6, 13.9), (6, 14.4), (9, 14.8), (12, 14.6), (15, 13.7), (18, 13.1), (22, 13.5), (26, 13.7), (31, 12.9), (36, 10.5), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
BACK = [(0, -2.0), (1.2, -1.0), (3, 1.5), (6, 6), (9, 10), (12, 13), (15, 15), (20, 17.0), (26, 17.4), (32, 16.0), (36.5, 12.6), (39.6, 8.2), (41.3, 4.2), (42, 0.6)]


@lru_cache
def young():
    out = [(0, 1.2), (0.45, 2.6), (0.9, 3.7), (1.7, 5.2), (2.6, 6.6), (3.8, 8.2), (5.5, 10.0), (7.2, 11.3), (8.8, 12.2), (11, 13.0), (14, 13.6), (18, 13.9), (24, 14.8), (29, 14.9), (33, 13.9), (36.5, 11.6), (39.6, 7.9), (41.3, 4.3), (42, 0.6)]
    return Planes(out, FRONT, BACK)


@lru_cache
def keen():
    """A grown woman's, long and lean: high cheekbones, from there one straight line to a narrow chin, a long straight nose."""
    out = [(0, 1.3), (0.45, 2.6), (0.9, 3.5), (1.7, 4.7), (2.6, 5.7), (3.8, 6.9), (5.5, 8.4), (7.2, 9.6), (8.8, 10.6), (11, 11.7), (14, 12.8), (18, 13.3), (24, 14.0), (29, 14.2), (33, 13.3), (36.5, 11.1), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 11.0), (0.4, 12.4), (1.0, 13.0), (2.0, 13.3), (3.6, 13.5), (6, 14.0), (9, 14.4), (12, 14.3), (15, 13.7), (18, 13.3), (22, 13.8), (26, 13.9), (31, 13.0), (36, 10.5), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    return Planes(out, front, BACK, mouth=7.4, nose=13.1, round=1.86, bridge=1.0, tip=1.36)


@lru_cache
def homely():
    """A woman of forty who laughs easily: full cheeks that run down into a small soft chin, a round high forehead, a short nose that turns up."""
    out = [(0, 1.2), (0.45, 2.5), (0.9, 3.6), (1.7, 4.9), (2.6, 6.1), (3.8, 7.6), (5.5, 9.5), (7.2, 11.1), (8.8, 12.3), (11, 13.4), (14, 14.0), (18, 13.9), (24, 14.6), (29, 14.7), (33, 13.8), (36.5, 11.5), (39.6, 7.8), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.2), (0.4, 11.5), (1.0, 12.3), (2.0, 13.0), (3.6, 13.6), (6, 14.2), (9, 14.6), (12, 14.4), (15, 13.6), (18, 13.3), (22, 13.7), (26, 13.9), (31, 13.1), (36, 10.7), (39.6, 6.9), (41.3, 3.5), (42, 0.5)]
    return Planes(out, front, BACK, mouth=7.2, nose=13.0, round=1.84, bridge=0.0, tip=1.30)


@lru_cache
def gracious():
    """A woman of twenty-six at her best: high soft cheeks, a jaw that runs in one easy line to a small round chin, a fine straight nose."""
    out = [(0, 1.3), (0.45, 2.5), (0.9, 3.4), (1.7, 4.7), (2.6, 5.8), (3.8, 7.2), (5.5, 8.9), (7.2, 10.3), (8.8, 11.4), (11, 12.5), (14, 13.4), (18, 13.7), (24, 14.4), (29, 14.5), (33, 13.6), (36.5, 11.4), (39.6, 7.7), (41.3, 4.2), (42, 0.6)]
    front = [(0, 11.0), (0.4, 12.3), (1.0, 13.0), (2.0, 13.5), (3.6, 13.8), (6, 14.3), (9, 14.6), (12, 14.4), (15, 13.6), (18, 13.2), (22, 13.7), (26, 13.8), (31, 13.0), (36, 10.6), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    # Under the tip it turns back softly, above it runs straight up to the brow.
    nose = [(9.2, 0), (10.4, 0.40), (11.4, 1.20), (12.2, 2.15), (12.9, 2.60), (13.7, 2.40), (15.0, 1.75), (16.8, 1.10), (19.0, 0.50), (21.5, 0)]
    return Planes(out, front, BACK, mouth=7.2, nose=12.7, round=1.84, rise=0.9, nosed=nose)


@lru_cache
def sturdy():
    """A strong woman of twenty-eight: nearly as wide at the mouth as at the eyes, a round corner to the jaw and from it an even line to a chin that
    knows its mind; a straight nose with a round tip, a low brow."""
    out = [(0, 1.7), (0.45, 3.0), (0.9, 3.9), (1.7, 5.3), (2.6, 6.6), (3.8, 8.3), (5.5, 10.2), (7.2, 11.4), (8.8, 12.0), (11, 12.5), (14, 12.9), (18, 13.4), (24, 14.4), (29, 14.6), (33, 13.7), (36.5, 11.4), (39.6, 7.7), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.8), (0.4, 12.1), (1.0, 12.9), (2.0, 13.4), (3.6, 13.6), (6, 14.2), (9, 14.6), (12, 14.4), (15, 13.7), (18, 13.4), (21.5, 14.0), (26, 13.8), (31, 12.8), (36, 10.4), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    nose = [(9.6, 0), (10.6, 0.45), (11.5, 1.45), (12.3, 2.50), (13.1, 2.85), (14.0, 2.60), (15.4, 1.95), (17.2, 1.30), (19.2, 0.60), (21.8, 0)]
    return Planes(out, front, BACK, mouth=7.1, nose=12.9, round=1.92, rise=0.8, cheek=(7.0, 12.0), nosed=nose)


@lru_cache
def refined():
    """A cool, tall woman of twenty-seven: a long oval without a corner anywhere, a high brow that goes straight up, and a long thin nose
    that runs down from it in one line; much room between nose and eyes, a small chin that keeps back."""
    out = [(0, 1.4), (0.45, 2.6), (0.9, 3.45), (1.7, 4.6), (2.6, 5.6), (3.8, 6.9), (5.5, 8.5), (7.2, 9.9), (8.8, 10.9), (11, 11.8), (14, 12.6), (18, 13.1), (24, 13.9), (29, 14.2), (33, 13.5), (36.5, 11.4), (39.6, 7.8), (41.3, 4.3), (42, 0.6)]
    front = [(0, 10.8), (0.4, 12.1), (1.0, 12.8), (2.0, 13.2), (3.6, 13.4), (6, 14.0), (9, 14.4), (12, 14.3), (15, 13.8), (18, 13.5), (22, 13.9), (26, 14.1), (31, 13.4), (36, 11.0), (39.6, 7.1), (41.3, 3.6), (42, 0.5)]
    nose = [(10.2, 0), (11.0, 0.35), (11.8, 1.35), (12.5, 2.70), (13.1, 3.10), (13.9, 2.80), (15.4, 2.05), (17.4, 1.35), (20.0, 0.70), (23.5, 0)]
    return Planes(out, front, BACK, mouth=7.5, nose=13.1, round=1.82, rise=0.8, nosed=nose)


@lru_cache
def pert():
    """A quick small woman of nineteen: a heart, broad over the cheekbones and from there straight down to a little pointed chin, and a short nose
    whose tip turns up."""
    out = [(0, 1.0), (0.45, 2.2), (0.9, 3.05), (1.7, 4.3), (2.6, 5.4), (3.8, 6.8), (5.5, 8.7), (7.2, 10.4), (8.8, 11.7), (11, 13.1), (14, 14.2), (18, 14.4), (24, 14.8), (29, 14.7), (33, 13.6), (36.5, 11.3), (39.6, 7.7), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.6), (0.4, 11.8), (1.0, 12.4), (2.0, 12.9), (3.6, 13.3), (6, 14.0), (9, 14.6), (12, 14.5), (15, 13.7), (18, 13.2), (22, 13.7), (26, 13.8), (31, 12.9), (36, 10.5), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    nose = [(10.4, 0), (11.4, 0.50), (12.3, 1.45), (13.0, 2.30), (13.6, 2.62), (14.2, 2.30), (15.2, 1.45), (16.6, 0.80), (18.6, 0.32), (21.0, 0)]
    return Planes(out, front, BACK, mouth=7.5, nose=13.2, round=1.80, rise=1.2, nosed=nose)


@lru_cache
def sly():
    """A thief's, small and light, like a fox: high cheekbones, under them the cheeks run in at once to a long narrow point, and a thin nose
    whose sharp tip looks a little down."""
    out = [(0, 1.5), (0.45, 2.85), (0.9, 3.65), (1.7, 4.6), (2.6, 5.4), (3.8, 6.4), (5.5, 7.9), (7.2, 9.35), (8.8, 10.5), (11, 12.0), (14, 13.5), (18, 14.3), (24, 14.4), (29, 14.3), (33, 13.3), (36.5, 11.1), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 11.2), (0.4, 12.5), (1.0, 13.0), (2.0, 13.3), (3.6, 13.5), (6, 14.0), (9, 14.4), (12, 14.3), (15, 13.6), (18, 13.1), (22, 13.6), (26, 13.8), (31, 12.9), (36, 10.4), (39.6, 6.7), (41.3, 3.4), (42, 0.5)]
    nose = [(10.8, 0), (11.6, 0.70), (12.3, 2.30), (12.8, 2.85), (13.4, 2.65), (14.6, 1.85), (16.4, 1.05), (18.8, 0.42), (21.6, 0)]
    return Planes(out, front, BACK, mouth=7.7, nose=12.9, round=2.0, rise=1.0, nosed=nose)


@lru_cache
def rugged():
    """A man of twenty-five who has been hit before: flat cheeks that go straight down to the corner of the jaw, from there a straight
    line to a broad square chin under the lips; a ridge over the eyes, a long nose with a bone in it, much face below it."""
    out = [(0, 2.5), (0.45, 3.6), (0.9, 4.3), (1.7, 5.2), (2.6, 6.1), (3.8, 7.2), (5.5, 8.5), (7.2, 9.6), (8.8, 10.5), (11, 11.4), (14, 12.3), (18, 13.0), (24, 13.7), (29, 13.9), (33, 13.0), (36.5, 11.0), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 9.3), (0.4, 10.8), (1.0, 11.8), (2.0, 12.5), (3.6, 12.7), (6, 13.6), (9, 14.4), (12, 14.4), (15, 13.8), (18, 13.2), (21.5, 14.4), (24, 14.3), (27, 13.9), (31, 12.9), (36, 10.5), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    # Straight from the brow to a blunt tip that does not look up.
    nose = [(11.8, 0), (12.4, 0.4), (13.0, 1.7), (13.6, 2.8), (14.2, 3.15), (15.0, 2.95), (16.5, 2.4), (18, 1.7), (20, 0.6), (22.5, 0)]
    return Planes(out, front, BACK, mouth=7.7, nose=14.0, round=1.9, rise=0.7, cheek=(4.5, 10.5), nosed=nose)


@lru_cache
def stout():
    """A man of forty-five, as broad as he is patient: cheeks as wide as the skull that go down to a wide round jaw, a heavy ridge over
    the eyes, and a short thick nose with a round end."""
    out = [(0, 2.9), (0.45, 4.2), (0.9, 5.1), (1.7, 6.3), (2.6, 7.4), (3.8, 8.7), (5.5, 10.2), (7.2, 11.4), (8.8, 12.3), (11, 13.2), (14, 13.9), (18, 14.3), (24, 14.6), (29, 14.5), (33, 13.6), (36.5, 11.5), (39.6, 7.9), (41.3, 4.4), (42, 0.6)]
    front = [(0, 9.8), (0.4, 11.2), (1.0, 12.1), (2.0, 12.8), (3.6, 13.1), (6, 13.9), (9, 14.6), (12, 14.6), (15, 13.9), (18, 13.4), (21.5, 14.7), (24, 14.6), (27, 14.1), (31, 13.0), (36, 10.5), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    nose = [(10.8, 0), (11.6, 0.9), (12.3, 2.2), (13.0, 3.0), (13.8, 3.1), (14.8, 2.6), (16.4, 1.8), (18.2, 1.2), (20, 0.5), (22, 0)]
    return Planes(out, front, BACK, mouth=7.6, nose=13.4, round=2.05, rise=0.6, cheek=(5.0, 11.0), nosed=nose, breadth=1.7)


@lru_cache
def dashing():
    """A young man who knows how he looks: long and slim, high cheekbones over cheeks that are nearly flat, a clear corner to the jaw and
    a narrow chin that is cut straight; a long straight nose with a fine tip that looks a little up."""
    out = [(0, 2.4), (0.45, 3.7), (0.9, 4.4), (1.7, 5.4), (2.6, 6.3), (3.8, 7.5), (5.5, 9.0), (7.2, 10.2), (8.8, 11.1), (11, 11.9), (14, 12.6), (18, 13.3), (24, 13.9), (29, 14.1), (33, 13.2), (36.5, 11.1), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.6), (0.4, 12.0), (1.0, 12.8), (2.0, 13.3), (3.6, 13.3), (6, 13.9), (9, 14.4), (12, 14.3), (15, 13.6), (18, 13.1), (21.5, 13.9), (26, 13.9), (31, 13.0), (36, 10.6), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    nose = [(10.8, 0), (11.6, 0.5), (12.4, 1.75), (13.1, 2.85), (13.7, 3.05), (14.5, 2.65), (16.0, 2.0), (17.8, 1.35), (19.8, 0.6), (22.4, 0)]
    return Planes(out, front, BACK, mouth=7.5, nose=13.5, round=1.92, rise=0.8, cheek=(6.0, 11.5), nosed=nose)


@lru_cache
def benign():
    """A man past sixty with time for everybody: a high round skull, full cheeks that have sunk a little towards the jaw, a small chin
    between them, and a broad soft nose with a round end."""
    out = [(0, 2.2), (0.45, 3.5), (0.9, 4.4), (1.7, 5.8), (2.6, 7.1), (3.8, 8.7), (5.5, 10.6), (7.2, 11.9), (8.8, 12.7), (11, 13.3), (14, 13.6), (18, 13.7), (24, 14.2), (28, 14.2), (32, 13.2), (35.5, 11.2), (39, 7.8), (41.2, 4.0), (42, 0.6)]
    front = [(0, 9.9), (0.4, 11.3), (1.0, 12.2), (2.0, 12.9), (3.6, 13.3), (6, 14.0), (9, 14.7), (12, 14.6), (15, 13.8), (18, 13.3), (21.5, 14.2), (25, 14.4), (29, 14.1), (33, 12.7), (36.5, 10.5), (39.6, 7.1), (41.3, 3.7), (42, 0.5)]
    nose = [(10.4, 0), (11.2, 0.8), (12.0, 2.1), (12.8, 2.85), (13.6, 2.90), (14.6, 2.35), (16.2, 1.55), (18.2, 0.95), (20.2, 0.40), (22.4, 0)]
    return Planes(out, front, BACK, mouth=7.5, nose=13.1, round=2.0, rise=0.7, cheek=(6.0, 11.5), nosed=nose, breadth=1.75)


@lru_cache
def still():
    """A woman of thirty who listens: long and narrow, high cheekbones with flat cheeks under them that run straight to a narrow, level chin;
    a long thin nose without any bend, a flat high brow."""
    out = [(0, 1.8), (0.45, 3.0), (0.9, 3.7), (1.7, 4.65), (2.6, 5.5), (3.8, 6.6), (5.5, 8.0), (7.2, 9.3), (8.8, 10.3), (11, 11.5), (14, 12.9), (18, 13.6), (24, 13.9), (29, 14.0), (33, 13.2), (36.5, 11.1), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.7), (0.4, 12.0), (1.0, 12.8), (2.0, 13.2), (3.6, 13.3), (6, 13.9), (9, 14.3), (12, 14.2), (15, 13.6), (18, 13.3), (22, 13.8), (26, 14.0), (31, 13.2), (36, 10.8), (39.6, 7.0), (41.3, 3.5), (42, 0.5)]
    nose = [(10.6, 0), (11.4, 0.45), (12.1, 1.60), (12.8, 2.60), (13.4, 2.80), (14.4, 2.40), (16.0, 1.80), (18.0, 1.20), (20.4, 0.55), (23.0, 0)]
    return Planes(out, front, BACK, mouth=7.5, nose=13.2, round=1.90, rise=0.9, cheek=(6.5, 12.0), nosed=nose)


@lru_cache
def noble():
    """A tall woman of thirty who is used to looking down a shaft: high wide cheekbones, a clear corner to the jaw and from there a straight
    line to a firm, level chin; a high nose with a slight bow in its bridge, which begins right under the brow."""
    out = [(0, 1.6), (0.45, 2.7), (0.9, 3.4), (1.7, 4.3), (2.6, 5.2), (3.8, 6.5), (5.5, 8.2), (7.2, 9.8), (8.8, 10.9), (11, 12.0), (14, 13.2), (18, 13.7), (24, 13.9), (29, 14.1), (33, 13.4), (36.5, 11.3), (39.6, 7.7), (41.3, 4.2), (42, 0.6)]
    front = [(0, 11.2), (0.4, 12.5), (1.0, 13.1), (2.0, 13.4), (3.6, 13.5), (6, 14.0), (9, 14.3), (12, 14.2), (15, 13.7), (18, 13.5), (22, 14.1), (26, 14.2), (31, 13.3), (36, 10.9), (39.6, 7.0), (41.3, 3.5), (42, 0.5)]
    nose = [(10.8, 0), (11.6, 0.50), (12.3, 1.75), (13.0, 2.85), (13.6, 3.20), (14.6, 3.15), (16.2, 3.00), (18.0, 2.40), (20.2, 1.25), (23.0, 0)]
    return Planes(out, front, BACK, mouth=7.6, nose=13.5, round=1.94, rise=0.9, cheek=(6.0, 11.5), nosed=nose)


@lru_cache
def stately():
    """A tall strong woman of thirty: a high clear brow, cheekbones high up, and from there one long line to a firm small chin; a straight
    nose with a strong bridge that begins between the brows."""
    out = [(0, 0.5), (0.45, 1.4), (0.9, 2.0), (1.7, 2.95), (2.6, 3.9), (3.8, 5.15), (5.5, 6.8), (7.2, 8.3), (8.8, 9.7), (11, 11.4), (14, 12.9), (18, 13.5), (24, 14.0), (29, 14.2), (33, 13.5), (36.5, 11.3), (39.6, 7.7), (41.3, 4.3), (42, 0.6)]
    front = [(0, 11.0), (0.4, 12.3), (1.0, 13.0), (2.0, 13.4), (3.6, 13.5), (6, 14.2), (9, 14.6), (12, 14.4), (15, 13.8), (18, 13.6), (22, 14.1), (26, 14.1), (31, 13.2), (36, 10.8), (39.6, 7.0), (41.3, 3.5), (42, 0.5)]
    nose = [(9.9, 0), (10.8, 0.45), (11.6, 1.55), (12.4, 2.75), (13.1, 3.00), (14.0, 2.50), (15.5, 1.75), (17.4, 1.05), (19.4, 0.45), (21.8, 0)]
    return Planes(out, front, BACK, mouth=7.4, nose=13.0, round=1.82, rise=2.1, cheek=(5.0, 12.8), nosed=nose, free=True)


@lru_cache
def seasoned():
    """A woman of forty who has led others: broad high cheekbones with a hollow under them, a jaw that narrows to one small round chin;
    a short straight nose, low in its bridge and broad at the tip, full lips."""
    out = [(0, 0.9), (0.45, 1.95), (0.9, 2.65), (1.7, 3.7), (2.6, 4.7), (3.8, 5.95), (5.5, 7.6), (7.2, 9.1), (8.8, 10.4), (11, 12.0), (14, 13.3), (18, 13.6), (24, 13.9), (29, 14.1), (33, 13.4), (36.5, 11.2), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 11.0), (0.4, 12.3), (1.0, 13.0), (2.0, 13.4), (3.6, 13.6), (6, 14.4), (9, 14.7), (12, 14.4), (15, 13.8), (18, 13.5), (22, 14.0), (26, 13.9), (31, 13.0), (36, 10.6), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    nose = [(9.8, 0), (10.7, 0.55), (11.5, 1.75), (12.3, 2.70), (13.1, 2.80), (14.1, 2.25), (15.6, 1.50), (17.4, 0.90), (19.4, 0.35), (21.8, 0)]
    return Planes(out, front, BACK, mouth=7.3, nose=12.8, round=1.80, rise=0.9, cheek=(7.0, 12.5), nosed=nose, free=True)


@lru_cache
def upright():
    """A knight of thirty: a long even face, straight sides down to a clear corner of the jaw, from there one straight line to a chin that is
    narrow and level; a straight nose whose bridge begins at the brow, and a high forehead."""
    out = [(0, 0.8), (0.45, 1.75), (0.9, 2.35), (1.7, 3.25), (2.6, 4.2), (3.8, 5.45), (5.5, 7.1), (7.2, 8.6), (8.8, 9.8), (11, 11.2), (14, 12.6), (18, 13.3), (24, 13.8), (29, 14.0), (33, 13.2), (36.5, 11.1), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.9), (0.4, 12.3), (1.0, 13.1), (2.0, 13.5), (3.6, 13.4), (6, 14.0), (9, 14.5), (12, 14.4), (15, 13.8), (18, 13.4), (19.6, 13.5), (22, 14.4), (26, 14.7), (31, 14.1), (36, 11.5), (39.6, 6.9), (41.3, 3.4), (42, 0.5)]
    nose = [(10.6, 0), (11.4, 0.55), (12.2, 1.9), (12.9, 2.9), (13.6, 3.0), (14.5, 2.65), (16.0, 2.1), (17.8, 1.35), (19.4, 0.6), (21.4, 0)]
    back = [(0, -2.0), (1.2, -1.0), (3, 1.5), (6, 6), (9, 9.8), (12, 12.4), (15, 14.0), (20, 15.6), (26, 16.0), (32, 14.9), (36.5, 12.0), (39.6, 8.0), (41.3, 4.2), (42, 0.6)]
    return Planes(out, front, back, mouth=7.5, nose=13.3, round=1.92, rise=2.0, cheek=(5.0, 11.5), nosed=nose, free=True)


@lru_cache
def gaunt():
    """A man of thirty-five who forgets to eat: a long narrow face, cheekbones that stand out over hollow cheeks, a long jaw to a small blunt
    chin; a thin nose with a bend high up, and a low brow over deep eyes."""
    out = [(0, 1.7), (0.45, 2.9), (0.9, 3.55), (1.7, 4.45), (2.6, 5.3), (3.8, 6.4), (5.5, 7.8), (7.2, 8.9), (8.8, 9.9), (11, 11.5), (13.5, 13.0), (18, 13.3), (24, 13.6), (29, 13.8), (33, 13.0), (36.5, 11.0), (39.6, 7.5), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.4), (0.4, 11.8), (1.0, 12.6), (2.0, 13.1), (3.6, 13.1), (6, 13.7), (9, 14.3), (12, 14.3), (15, 13.7), (18, 13.3), (21.5, 14.3), (25, 14.2), (30, 13.3), (36, 10.6), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    nose = [(10.9, 0), (11.7, 0.5), (12.5, 1.9), (13.2, 3.0), (13.9, 3.1), (14.8, 2.75), (16.2, 2.45), (17.6, 1.9), (19.4, 0.8), (22.0, 0)]
    return Planes(out, front, BACK, mouth=7.6, nose=13.6, round=1.88, rise=0.8, cheek=(5.0, 11.0), nosed=nose, free=True)


@lru_cache
def bold():
    """A man of thirty who goes in first: a low brow that leans back over a heavy ridge, eyes set deep under it, a nose bent like a hawk's
    beak, wide cheekbones, and from there long flat cheeks to a small chin that is pushed forward."""
    out = [(0, 1.3), (0.45, 2.4), (0.9, 3.0), (1.7, 3.9), (2.6, 4.8), (3.8, 6.05), (5.5, 7.8), (7.2, 9.3), (8.8, 10.5), (11, 12.0), (14, 13.4), (18, 13.8), (24, 14.0), (29, 14.1), (33, 13.3), (36.5, 11.2), (39.6, 7.7), (41.3, 4.2), (42, 0.6)]
    front = [(0, 11.2), (0.4, 12.6), (1.0, 13.4), (2.0, 13.9), (3.6, 13.6), (6, 14.1), (9, 14.5), (12, 14.3), (15, 13.6), (18, 13.0), (19.6, 13.5), (21.5, 14.5), (24, 14.5), (28, 13.8), (31, 12.9), (36, 10.4), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    back = [(0, -2.0), (1.2, -1.0), (3, 1.5), (6, 6), (9, 9.8), (12, 12.4), (15, 13.6), (20, 14.9), (26, 15.3), (32, 14.2), (36.5, 11.4), (39.6, 7.8), (41.3, 4.2), (42, 0.6)]
    nose = [(10.9, 0), (11.7, 0.55), (12.4, 1.8), (13.0, 2.75), (13.7, 3.15), (14.7, 3.20), (16.0, 2.90), (17.4, 2.15), (19.2, 0.95), (21.4, 0)]
    return Planes(out, front, back, mouth=7.6, nose=13.5, round=1.92, rise=0.9, cheek=(5.0, 11.5), nosed=nose, free=True)


@lru_cache
def staunch():
    """A man of forty who stood in the front rank and then took vows: a broad level forehead, straight sides that go down to a clear corner
    of the jaw, a chin that is blunt but no wider than half his mouth; a broad straight nose, broken once and set well."""
    out = [(0, 1.5), (0.45, 2.7), (0.9, 3.4), (1.7, 4.4), (2.6, 5.4), (3.8, 6.8), (5.5, 8.6), (7.2, 10.1), (8.8, 11.2), (11, 12.3), (14, 13.2), (18, 13.7), (24, 14.2), (29, 14.4), (33, 13.6), (36.5, 11.5), (39.6, 7.9), (41.3, 4.3), (42, 0.6)]
    front = [(0, 10.4), (0.4, 11.8), (1.0, 12.6), (2.0, 13.1), (3.6, 13.1), (6, 13.8), (9, 14.5), (12, 14.5), (15, 13.9), (18, 13.4), (20.5, 14.2), (24, 14.7), (28, 14.5), (32, 13.4), (36, 11.2), (39.6, 7.0), (41.3, 3.5), (42, 0.5)]
    back = [(0, -2.0), (1.2, -1.0), (3, 1.5), (6, 6.2), (9, 10.2), (12, 12.8), (15, 13.9), (20, 14.9), (26, 15.2), (32, 14.2), (36.5, 11.5), (39.6, 7.8), (41.3, 4.2), (42, 0.6)]
    nose = [(10.7, 0), (11.5, 0.7), (12.2, 2.0), (12.9, 2.95), (13.7, 3.05), (14.8, 2.55), (16.2, 2.15), (17.4, 1.85), (19.0, 0.8), (21.2, 0)]
    return Planes(out, front, back, mouth=7.6, nose=13.4, round=1.96, rise=1.0, cheek=(5.0, 11.2), nosed=nose, breadth=1.42, free=True)


@lru_cache
def haughty():
    """An old man, thin and vain: cheekbones that stand out like edges over hollow cheeks, from there one straight line to the smallest
    chin of all, which is pushed forward; a long sharp nose with a high bridge, and a forehead that goes straight up."""
    out = [(0, 0.7), (0.45, 1.6), (0.9, 2.15), (1.7, 2.95), (2.6, 3.8), (3.8, 4.95), (5.5, 6.5), (7.2, 7.9), (8.8, 9.2), (11, 10.9), (13.5, 12.4), (18, 12.8), (24, 13.2), (29, 13.5), (33, 12.8), (36.5, 10.9), (39.6, 7.5), (41.3, 4.2), (42, 0.6)]
    front = [(0, 11.3), (0.4, 12.8), (1.0, 13.6), (2.0, 13.9), (3.6, 13.6), (6, 13.9), (9, 14.4), (12, 14.3), (15, 13.6), (18, 13.4), (20.5, 14.0), (24, 14.5), (28, 14.4), (32, 13.4), (36, 11.2), (39.6, 7.0), (41.3, 3.5), (42, 0.5)]
    back = [(0, -2.0), (1.2, -1.0), (3, 1.5), (6, 6), (9, 9.8), (12, 12.3), (15, 13.6), (20, 14.8), (26, 15.2), (32, 14.2), (36.5, 11.5), (39.6, 7.8), (41.3, 4.2), (42, 0.6)]
    nose = [(10.4, 0), (11.2, 0.6), (12.0, 2.15), (12.7, 3.40), (13.4, 3.65), (14.4, 3.30), (16.0, 2.90), (17.6, 2.25), (19.4, 1.10), (21.8, 0)]
    return Planes(out, front, back, mouth=7.3, nose=13.1, round=1.80, rise=1.4, cheek=(4.6, 11.6), nosed=nose, breadth=0.95, free=True)


@lru_cache
def flinty():
    """A man of fifty who has stood at a gate in all weathers: a heavy ridge over the eyes, flat cheeks with a little hollow, a clear corner to
    the jaw and from there two straight lines to a firm chin; a straight nose with a hard bridge and a blunt tip that looks down."""
    out = [(0, 1.1), (0.45, 2.2), (0.9, 2.9), (1.7, 4.2), (2.6, 5.6), (3.8, 7.3), (5.5, 9.4), (7.2, 10.75), (8.8, 11.45), (11, 12.2), (14, 13.0), (18, 13.4), (24, 13.9), (29, 14.1), (33, 13.3), (36.5, 11.2), (39.6, 7.7), (41.3, 4.3), (42, 0.6)]
    front = [(0, 10.8), (0.4, 12.2), (1.0, 13.0), (2.0, 13.5), (3.6, 13.3), (6, 13.9), (9, 14.5), (12, 14.4), (15, 13.7), (18, 13.1), (20.0, 13.9), (22, 14.7), (25, 14.6), (29, 14.1), (33, 12.8), (36.5, 10.6), (39.6, 6.9), (41.3, 3.4), (42, 0.5)]
    back = [(0, -2.0), (1.2, -1.0), (3, 1.5), (6, 6.1), (9, 10.0), (12, 12.5), (15, 13.6), (20, 14.7), (26, 15.0), (32, 14.0), (36.5, 11.4), (39.6, 7.8), (41.3, 4.2), (42, 0.6)]
    nose = [(10.5, 0), (11.3, 0.55), (12.0, 2.0), (12.7, 3.15), (13.5, 3.30), (14.6, 2.95), (16.2, 2.55), (17.8, 1.95), (19.4, 0.85), (21.6, 0)]
    return Planes(out, front, back, mouth=7.6, nose=13.2, round=1.90, rise=1.3, cheek=(4.8, 11.3), nosed=nose, breadth=1.22, free=True)


@lru_cache
def tender():
    """A small old woman: the cheeks have come down and lie soft beside the mouth, below the cheekbones they are a little hollow; the lips
    have drawn in, so that chin and nose stand forward; the tip of the nose has sunk and grown round."""
    out = [(0, 1.3), (0.45, 2.4), (0.9, 3.2), (1.7, 4.0), (2.4, 4.9), (3.2, 6.2), (4.2, 7.7), (5.5, 8.8), (7.2, 9.4), (8.8, 10.1), (11, 11.6), (14, 13.2), (18, 13.4), (24, 13.8), (29, 14.0), (33, 13.2), (36.5, 11.1), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 11.4), (0.4, 12.9), (1.0, 13.6), (2.0, 13.8), (3.6, 13.3), (6, 13.4), (9, 14.0), (12, 14.2), (15, 13.6), (18, 13.2), (22, 13.8), (26, 14.0), (31, 13.2), (36, 10.8), (39.6, 6.9), (41.3, 3.5), (42, 0.5)]
    back = [(0, -2.0), (1.2, -1.0), (3, 1.5), (6, 6), (9, 9.6), (12, 12.0), (15, 13.3), (20, 14.4), (26, 14.6), (32, 13.5), (36.5, 11.0), (39.6, 7.5), (41.3, 4.1), (42, 0.6)]
    nose = [(9.4, 0), (10.4, 0.70), (11.2, 2.05), (11.9, 2.90), (12.7, 3.00), (13.8, 2.55), (15.4, 1.95), (17.2, 1.35), (19.4, 0.60), (22.0, 0)]
    return Planes(out, front, back, mouth=7.0, nose=12.4, round=1.84, rise=1.3, cheek=(4.8, 11.4), nosed=nose, breadth=1.12, free=True)


@lru_cache
def daring():
    """A woman of twenty-eight who has seen the joke already: high cheekbones, a little hollow under them, one quick line to a small round chin;
    a short straight nose, somewhat broad at the tip, full lips."""
    out = [(0, 0.82), (0.45, 1.96), (0.9, 2.74), (1.7, 4.05), (2.6, 5.17), (3.8, 6.51), (5.5, 8.26), (7.2, 9.77), (8.8, 11.08), (11, 12.35), (14, 13.6), (18, 13.8), (24, 14.1), (29, 14.2), (33, 13.4), (36.5, 11.2), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.7), (0.4, 11.9), (1.0, 12.55), (2.0, 13.05), (3.6, 13.8), (6, 14.4), (9, 14.7), (12, 14.4), (15, 13.7), (18, 13.3), (22, 13.8), (26, 13.8), (31, 12.9), (36, 10.5), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    nose = [(9.8, 0), (10.8, 0.50), (11.6, 1.55), (12.4, 2.45), (13.1, 2.60), (14.0, 2.15), (15.4, 1.45), (17.2, 0.85), (19.2, 0.35), (21.6, 0)]
    return Planes(out, front, BACK, mouth=7.2, nose=12.8, round=1.92, rise=3.0, cheek=(7.5, 12.8), nosed=nose, breadth=1.22, free=True)


@lru_cache
def merry():
    """A woman of twenty-four who is about to laugh: full cheeks that sit high, under them an easy line to a small chin; a short nose that looks up."""
    out = [(0, 0.9), (0.45, 2.0), (0.9, 2.8), (1.7, 4.0), (2.6, 5.15), (3.8, 6.7), (5.5, 8.8), (7.2, 10.6), (8.8, 11.9), (11, 13.0), (14, 13.7), (18, 13.8), (24, 14.2), (29, 14.3), (33, 13.4), (36.5, 11.2), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.7), (0.4, 12.0), (1.0, 12.7), (2.0, 13.2), (3.6, 13.7), (6, 14.4), (9, 14.8), (12, 14.5), (15, 13.6), (18, 13.1), (22, 13.5), (26, 13.8), (31, 13.0), (36, 10.6), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    return Planes(out, front, BACK, mouth=7.0, nose=12.3, round=1.79, rise=1.4, bridge=0.0, tip=1.15, free=True)


@lru_cache
def exact():
    """A woman of thirty-two who misses nothing: a slim even oval, cheekbones that hardly show, a clean line down to a small firm chin;
    a straight narrow nose, set low."""
    out = [(0, 0.78), (0.45, 1.86), (0.9, 2.6), (1.7, 3.82), (2.6, 4.85), (3.8, 6.08), (5.5, 7.64), (7.2, 8.97), (8.8, 10.09), (11, 11.55), (14, 12.7), (18, 13.2), (24, 14.0), (29, 14.2), (33, 13.4), (36.5, 11.2), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.9), (0.4, 12.1), (1.0, 12.75), (2.0, 13.15), (3.6, 13.7), (6, 14.45), (9, 14.5), (12, 14.4), (15, 13.7), (18, 13.3), (22, 13.8), (26, 14.0), (31, 13.2), (36, 10.8), (39.6, 6.9), (41.3, 3.5), (42, 0.5)]
    nose = [(10.0, 0), (10.9, 0.40), (11.7, 1.35), (12.4, 2.45), (13.0, 2.80), (13.9, 2.50), (15.4, 1.80), (17.4, 1.15), (19.8, 0.55), (22.6, 0)]
    return Planes(out, front, BACK, mouth=7.3, nose=13.0, round=1.92, rise=3.0, nosed=nose, breadth=0.98, free=True)


@lru_cache
def poised():
    """A woman of thirty-five who keeps what she thinks to herself: a long slim oval, cheekbones high up, straight sides to a narrow chin; a fine
    straight nose with a clear bridge."""
    out = [(0, 0.8), (0.45, 1.89), (0.9, 2.65), (1.7, 3.9), (2.6, 4.96), (3.8, 6.2), (5.5, 7.81), (7.2, 9.15), (8.8, 10.3), (11, 11.7), (14, 13.05), (18, 13.4), (24, 14.0), (29, 14.2), (33, 13.4), (36.5, 11.2), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.8), (0.4, 12.0), (1.0, 12.65), (2.0, 13.15), (3.6, 13.7), (6, 14.45), (9, 14.6), (12, 14.4), (15, 13.7), (18, 13.4), (22, 13.9), (26, 14.0), (31, 13.1), (36, 10.7), (39.6, 6.9), (41.3, 3.5), (42, 0.5)]
    nose = [(10.0, 0), (10.9, 0.45), (11.7, 1.50), (12.5, 2.65), (13.1, 2.90), (14.0, 2.45), (15.6, 1.75), (17.5, 1.10), (19.6, 0.50), (22.0, 0)]
    return Planes(out, front, BACK, mouth=7.3, nose=13.0, round=1.92, rise=3.0, cheek=(6.0, 12.6), nosed=nose, breadth=1.0, free=True)


@lru_cache
def openly():
    """A man of thirty who likes people: a broad even face, full cheekbones, a square jaw that is rounded at its corners, a firm chin;
    a straight nose, broad at the tip."""
    out = [(0, 2.0), (0.45, 3.2), (0.9, 3.9), (1.7, 4.9), (2.6, 5.8), (3.8, 7.0), (5.5, 8.5), (7.2, 9.6), (8.8, 10.4), (11, 11.4), (14, 12.6), (18, 13.2), (24, 13.9), (29, 14.1), (33, 13.3), (36.5, 11.2), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.7), (0.4, 12.1), (1.0, 12.9), (2.0, 13.4), (3.6, 13.4), (6, 14.0), (9, 14.5), (12, 14.4), (15, 13.7), (18, 13.2), (20.5, 13.7), (23, 14.3), (27, 14.2), (31, 13.2), (36, 10.7), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    nose = [(10.4, 0), (11.2, 0.6), (12.0, 1.9), (12.8, 2.95), (13.5, 3.05), (14.4, 2.65), (16.0, 1.95), (17.8, 1.30), (19.6, 0.55), (21.8, 0)]
    return Planes(out, front, BACK, mouth=7.5, nose=13.2, round=1.90, rise=1.1, cheek=(5.5, 11.8), nosed=nose, breadth=1.28, free=True)


@lru_cache
def sleepless():
    """A man of twenty-eight who forgets to eat: long and narrow, high cheekbones, cheeks a little hollow below them, slim down to a
    pointed chin; a long straight nose."""
    out = [(0, 1.23), (0.45, 2.41), (0.9, 3.25), (1.7, 4.53), (2.6, 5.66), (3.8, 6.9), (5.5, 8.44), (7.2, 9.66), (8.8, 10.64), (11, 11.73), (14, 12.75), (18, 13.3), (24, 13.9), (29, 14.1), (33, 13.3), (36.5, 11.2), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.68), (0.4, 11.92), (1.0, 12.69), (2.0, 13.27), (3.6, 13.76), (6, 14.47), (9, 14.4), (12, 14.2), (15, 13.5), (18, 13.1), (21.5, 13.8), (26, 13.9), (31, 13.0), (36, 10.6), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
    nose = [(10.4, 0), (11.2, 0.5), (12.0, 1.75), (12.8, 2.95), (13.4, 3.10), (14.3, 2.65), (16.0, 1.95), (18.0, 1.30), (20.0, 0.60), (22.6, 0)]
    return Planes(out, front, BACK, mouth=7.3, nose=13.2, round=1.94, rise=2.6, cheek=(6.0, 12.0), nosed=nose, breadth=1.05, free=True)


@lru_cache
def serene():
    """A woman of thirty-five who holds her head high: a long oval with clear cheekbones, a slim jaw and a small firm chin; a straight nose,
    a little broad at its tip."""
    out = [(0, 0.9), (0.45, 2.0), (0.9, 2.82), (1.7, 4.12), (2.6, 5.28), (3.8, 6.63), (5.5, 8.29), (7.2, 9.67), (8.8, 10.77), (11, 12.03), (14, 13.15), (18, 13.4), (24, 14.0), (29, 14.2), (33, 13.4), (36.5, 11.2), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.8), (0.4, 12.0), (1.0, 12.65), (2.0, 13.15), (3.6, 13.7), (6, 14.45), (9, 14.8), (12, 14.5), (15, 13.7), (18, 13.3), (22, 13.8), (26, 14.0), (31, 13.2), (36, 10.8), (39.6, 6.9), (41.3, 3.5), (42, 0.5)]
    nose = [(10.0, 0), (10.8, 0.55), (11.6, 1.65), (12.4, 2.70), (13.0, 2.85), (13.9, 2.45), (15.5, 1.75), (17.4, 1.10), (19.4, 0.45), (21.6, 0)]
    return Planes(out, front, BACK, mouth=7.3, nose=12.9, round=1.92, rise=3.0, cheek=(6.0, 12.2), nosed=nose, breadth=1.22, free=True)


@lru_cache
def steady():
    """A woman of thirty who swings a hammer all day: broad high cheekbones, a firm line from there to a small chin that is a little
    square; a short straight nose, low in its bridge and broad at the tip, full lips, a high round forehead."""
    out = [(0, 0.98), (0.45, 2.15), (0.9, 2.98), (1.7, 4.33), (2.6, 5.48), (3.8, 6.82), (5.5, 8.57), (7.2, 9.96), (8.8, 11.09), (11, 12.38), (14, 13.45), (18, 13.6), (24, 14.0), (29, 14.2), (33, 13.4), (36.5, 11.2), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.6), (0.4, 11.8), (1.0, 12.55), (2.0, 13.15), (3.6, 13.7), (6, 14.45), (9, 14.7), (12, 14.4), (15, 13.7), (18, 13.4), (22, 14.0), (26, 14.1), (31, 13.3), (36, 10.8), (39.6, 6.9), (41.3, 3.4), (42, 0.5)]
    nose = [(9.8, 0), (10.7, 0.55), (11.5, 1.70), (12.3, 2.60), (13.1, 2.70), (14.0, 2.20), (15.5, 1.50), (17.3, 0.90), (19.3, 0.35), (21.6, 0)]
    return Planes(out, front, BACK, mouth=7.3, nose=12.8, round=1.92, rise=3.0, cheek=(6.5, 12.6), nosed=nose, breadth=1.32, free=True)


@lru_cache
def hardy():
    """A man of fifty who has walked all his life: a long lean face, cheekbones high up with flat cheeks under them, straight sides down to a
    clear corner of the jaw and a level chin of middling breadth; a long straight nose with a hard bridge, under a brow that has some weight."""
    out = [(0, 1.4), (0.45, 2.5), (0.9, 3.15), (1.7, 4.1), (2.6, 5.0), (3.8, 6.1), (5.5, 7.5), (7.2, 8.65), (8.8, 9.45), (11, 10.45), (14, 11.7), (18, 12.6), (24, 13.5), (29, 13.8), (33, 13.1), (36.5, 11.1), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
    front = [(0, 10.7), (0.4, 12.1), (1.0, 12.9), (2.0, 13.4), (3.6, 13.3), (6, 13.9), (9, 14.5), (12, 14.4), (15, 13.7), (18, 13.2), (20.2, 13.8), (22.5, 14.5), (26, 14.4), (30, 13.7), (34, 12.1), (37, 9.9), (39.6, 6.9), (41.3, 3.4), (42, 0.5)]
    back = [(0, -2.0), (1.2, -1.0), (3, 1.5), (6, 6), (9, 9.8), (12, 12.4), (15, 13.9), (20, 15.2), (26, 15.6), (32, 14.5), (36.5, 11.7), (39.6, 7.9), (41.3, 4.2), (42, 0.6)]
    nose = [(10.8, 0), (11.6, 0.55), (12.3, 1.9), (13.0, 3.00), (13.7, 3.20), (14.7, 2.85), (16.2, 2.35), (17.8, 1.65), (19.6, 0.75), (21.8, 0)]
    return Planes(out, front, back, mouth=7.6, nose=13.5, round=1.90, rise=1.2, cheek=(4.8, 11.2), nosed=nose, breadth=1.18, free=True)


def under_chin(head, fine=0.0015, ends=(90, 48), lean=0.0, high=0.0150, dark=0.80, climb=None, runs_out=None):
    """
    Paints the underside of a chin, for `head_part`: in the shade like the neck behind it, with a line where it begins. In soft light
    from the front the two have the same tone, and the chin melted into the neck; the outline runs dry there, as it ends in skin.
    `fine`: half the breadth of the line; a narrow chin shows more of it. `ends`: how far
    round the line is gone, and up to where it has its full breadth; on a head held high it hooks down at its ends if it goes on too long.
    `lean`: how steeply the edge climbs towards the ears, for a head held high: there the jaw beside the chin sinks, and the chin looks cut off.
    `dark`: how much of the light the line takes; on dark skin the full measure is a black stroke with a pale seam.
    `high`: up to where the edge follows the outline of the face; below that it runs level, which makes a wave where the neck is broader than the chin.
    `climb`: instead of `lean` and `high`, how steeply the edge rises from the chin back to the ear, in one line. A level edge that drops
    to the chin in a step reads from three quarters as a bag of skin.
    `runs_out`: from which angle on the edge leaves the outline of the face and rises evenly to the ear, thinner and thinner. Otherwise
    it bends where it reaches `high`: a bump at the back of the jaw, and the outline above it stops short with a hook.
    """

    def paint(skin, p):
        q = head().bend(p)
        # The edge of the face as it is seen from the front: for each height the widest point ahead of the ears.
        rows, cols, _ = q.shape
        x, y = np.abs(q[..., 0]), q[..., 1] - CHIN
        ahead = np.abs(np.linspace(-180, 180, cols)) < 80
        far = x[1:16][:, ahead].max(1)
        at = np.linspace(0, far[-1], 60)
        edge = np.interp(at, np.maximum.accumulate(far), y[1:16][:, ahead].max(1))
        for _ in range(40):  # one bow, also under a square chin
            edge = np.convolve(np.concatenate([edge[1:2], edge, edge[-1:]]), (0.25, 0.5, 0.25), "valid")
        edge = np.minimum(edge + 0.0011, high if climb is None else 1.0)  # a little above it, or nobody would see it
        steep = np.interp(x, at, np.gradient(edge, at))
        above = (y - np.interp(x, at, edge) - lean * np.maximum(q[1:4, :, 2].max() - q[..., 2] - 0.004, 0)) / np.sqrt(1 + steep**2)
        if climb is not None:
            back = np.maximum(q[1:4, :, 2].max() - q[..., 2], 0)
            line = 0.0026 + climb * np.sqrt(back**2 + 0.006**2) - climb * 0.006
            above, level = (y - np.interp(x, at, edge)) / np.sqrt(1 + steep**2), (y - line) / np.sqrt(1 + climb**2)
            above = 0.0012 * np.logaddexp(above / 0.0012, level / 0.0012)  # whichever edge lies lower, without a corner between them
        # Measured half as seen from the front, half along the skin, or the line would be broad from the side.
        n = np.cross(np.gradient(q, axis=1), np.gradient(q, axis=0))
        n = n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-12)
        across = (n[..., 1] - n[..., 0] * np.sign(q[..., 0]) * steep) / np.sqrt(1 + steep**2)
        above = above / np.maximum(np.sqrt(1 - np.minimum(across**2, 1)), 0.16) ** 0.6
        above[0] = above[1]
        if runs_out:
            # Where the edge lies on each column of points; from `runs_out` on a curve of its own.
            turn = np.abs(np.linspace(-180, 180, cols))
            lies = np.array([np.interp(0, np.maximum.accumulate(above[1:16, c]) + np.arange(15) * 1e-9, y[1:16, c]) for c in range(cols)])
            middle = cols // 2
            here, right = turn[middle:], lies[middle:]
            start, tilt = np.interp(runs_out, here, right), (np.interp(runs_out, here, right) - np.interp(runs_out - 14, here, right)) / 14
            t = np.clip((turn - runs_out) / (92 - runs_out), 0, 1)
            rise = high + 0.0080 - start
            m = min(tilt * (92 - runs_out), 1.5 * rise)
            own = start + m * (t**3 - 2 * t**2 + t) + rise * (3 * t**2 - 2 * t**3)
            lies = np.where(turn > runs_out, own, lies)
            along = np.linalg.norm(np.gradient(q[8], axis=0), axis=1)
            slant = np.gradient(lies) / np.maximum(along, 1e-5)
            level = (y - lies) / np.sqrt(1 + slant**2) / np.maximum(np.sqrt(1 - np.minimum(n[..., 1] ** 2, 1)), 0.16) ** 0.6
            level[0] = level[1]
            k = smooth(runs_out - 12, runs_out, turn)
            above = above * (1 - k) + level * k
        # Beside the neck all is in the shade up to the corner of the jaw, or a pale speck is left between the line and the outline.
        beside = smooth(66, 80, np.abs(np.linspace(-180, 180, cols))) * (0 if runs_out else 1)
        above = above * (1 - beside) + (np.minimum(above, y - high - 0.0035) if climb is None else level) * beside
        # Below the edge the skin runs nearly level, and still less of that belongs to the line.
        flat = np.sqrt(1 - np.minimum(1, n[..., 1] ** 2))
        above = np.where(above < 0, above * 0.6 / np.maximum(flat, 0.2), above)

        def tone(u, v):
            # Row 0 lies at the foot of the picture.
            r, c = np.clip((1 - v) * (rows - 1), 0, rows - 1.001), np.clip(u * (cols - 1), 0, cols - 1.001)
            i, j = r.astype(int), c.astype(int)
            s, t = r - i, c - j
            here = (above[i, j] * (1 - t) + above[i, j + 1] * t) * (1 - s) + (above[i + 1, j] * (1 - t) + above[i + 1, j + 1] * t) * s
            wide = fine * smooth(*ends, np.abs(u - 0.5) * 360)
            line = smooth(0.0003, -0.0002, np.abs(here) - wide) * smooth(88, 66, np.abs(u - 0.5) * 360)
            return (1 - 0.24 * smooth(0.0002, -0.0002, here)) * (1 - dark * line)

        skin.shade(tone)
        # No outline from below: it came through the neck in dashes.
        return smooth(0, 0.0014, above) * np.where(ahead, 1, smooth(0.012, 0.020, y))

    return paint


def wearer(head, wide, leg, up, hairline, breast=1.34):
    """
    What `build.py` asks of a person's module, for somebody with a head of planes: `surface`, `build` and `bare`. The same three
    serve the file for play and the one for close-ups, so both heads come from one source.

    `head`: gives the head, such as `young`. `wide(y)`: how much wider the body is at a height. `leg`, `up`: how long the legs
    are, and how far that moves everything above them. `hairline(a)`: how high over the chin the hair starts, `a` degrees from
    the front; skin well above it is left out, and so is all below `breast`, under the clothes.
    """

    def surface(a, h):
        """The skin at angle `a` and height `h` over the chin."""
        return head().surface(a, h)

    def build(p, worn=False):
        p = np.asarray(p, float) * 1.0
        if not worn:
            p = head().bend(p)
        y = p[..., 1].copy()
        p *= wide(y)
        p[..., 1] = np.where(y < 0.95, y * leg, y + up)
        return p

    def bare(entry):
        p, *_, faces, _ = entry.mesh
        a = np.degrees(np.abs(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
        hidden = (p[:, 1] - CHIN > hairline(a) + 0.020) | (p[:, 1] < breast)
        mesh = list(entry.mesh)
        mesh[-2] = faces[~hidden[faces].all(1)]
        entry.mesh = tuple(mesh)

    return surface, build, bare
