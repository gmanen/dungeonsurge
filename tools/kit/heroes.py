"""The heads a player chooses from. All of them share one skull, so that every head of hair fits every face: above the eyes and behind
the ears they are the same, and what tells them apart lies below: the jaw, the chin, the cheeks and the nose."""

from functools import lru_cache

import numpy as np

import planes
from body import CHIN
from mesh import curve, smooth

SKULL = [(18, 13.4), (24, 14.2), (29, 14.3), (33, 13.4), (36.5, 11.2), (39.6, 7.6), (41.3, 4.2), (42, 0.6)]
ABOVE = [(24, 14.0), (26, 13.9), (31, 12.9), (36, 10.5), (39.6, 6.8), (41.3, 3.4), (42, 0.5)]
HIGH = (0, 0.45, 0.9, 1.7, 2.6, 3.8, 5.5, 7.2, 8.8, 11, 14)  # where the outlines of the jaw are given


def head(jaw, front, brow, **o):
    """`jaw`: half its width at `HIGH`. `front`: the middle line below the eyes. `brow`: how far it stands out over them."""
    return planes.Planes([*zip(HIGH, jaw), *SKULL], [*front, (18, 13.2), (21.5, brow), *ABOVE], planes.BACK, **o)


@lru_cache
def candid():
    """Open: an even oval, a chin with a soft square to it, a straight nose. Nothing in it is held back."""
    jaw = (1.5, 2.7, 3.4, 4.4, 5.3, 6.6, 8.3, 9.7, 10.8, 11.9, 12.9)
    front = [(0, 10.0), (0.4, 11.5), (1.0, 12.4), (2.0, 12.9), (3.6, 13.1), (6, 13.9), (9, 14.5), (12, 14.4), (15, 13.7)]
    nose = [(10.8, 0), (11.6, 0.5), (12.3, 1.6), (13.0, 2.55), (13.6, 2.75), (14.5, 2.4), (16, 1.7), (17.8, 1.0), (20, 0.4), (22.5, 0)]
    return head(jaw, front, 13.9, mouth=7.4, nose=13.4, round=1.88, rise=0.8, cheek=(6.5, 11.5), nosed=nose)


@lru_cache
def severe():
    """Stern: long and lean, hollow under the cheekbones, a narrow square chin, a high nose with a hook in its bridge."""
    jaw = (1.5, 2.6, 3.2, 4.0, 4.8, 5.9, 7.4, 8.7, 9.8, 11.2, 12.5)
    front = [(0, 10.0), (0.4, 11.5), (1.0, 12.5), (2.0, 13.0), (3.6, 13.0), (6, 13.7), (9, 14.4), (12, 14.4), (15, 13.8)]
    nose = [(12.0, 0), (12.7, 0.5), (13.4, 1.9), (14.0, 3.0), (14.6, 3.4), (15.4, 3.3), (16.8, 2.9), (18.3, 2.1), (20.2, 0.8), (22.8, 0)]
    return head(jaw, front, 14.4, mouth=7.9, nose=14.4, round=1.9, rise=0.7, cheek=(3.5, 10.0), nosed=nose)


@lru_cache
def boyish():
    """Youthful: seventeen, the cheeks still full and the chin small, all of it low in the face, a short nose that looks up."""
    jaw = (1.2, 2.4, 3.2, 4.4, 5.6, 7.2, 9.4, 11.1, 12.4, 13.3, 13.7)
    front = [(0, 10.6), (0.4, 12.0), (1.0, 12.7), (2.0, 13.2), (3.6, 13.7), (6, 14.3), (9, 14.7), (12, 14.5), (15, 13.6)]
    return head(jaw, front, 13.4, mouth=6.9, nose=12.2, round=1.80, rise=1.3, bridge=0.2, tip=1.15)


@lru_cache
def broad():
    """Broad: the cheeks go straight down to a heavy corner, the chin is wide and stands out, a short thick nose that was broken once."""
    jaw = (1.9, 3.1, 3.8, 4.9, 6.0, 7.6, 9.6, 11.2, 12.3, 13.2, 13.6)
    front = [(0, 9.8), (0.4, 11.4), (1.0, 12.5), (2.0, 13.1), (3.6, 13.0), (6, 13.7), (9, 14.4), (12, 14.4), (15, 13.8)]
    nose = [(11.0, 0), (11.7, 0.6), (12.4, 2.0), (13.0, 2.9), (13.7, 3.0), (14.8, 2.5), (16.0, 2.1), (17.2, 1.6), (19.4, 0.5), (22, 0)]
    return head(jaw, front, 14.6, mouth=7.5, nose=13.6, round=2.0, rise=0.5, cheek=(4.5, 10.5), nosed=nose)


@lru_cache
def tender():
    """Soft: full cheeks low in the face, from them one easy curve to a small round chin, a short nose."""
    jaw = (1.2, 2.3, 3.1, 4.2, 5.2, 6.6, 8.5, 10.1, 11.4, 12.6, 13.3)
    front = [(0, 10.8), (0.4, 12.1), (1.0, 12.8), (2.0, 13.3), (3.6, 13.8), (6, 14.4), (9, 14.8), (12, 14.6), (15, 13.6)]
    return head(jaw, front, 13.4, mouth=6.9, nose=12.1, round=1.79, rise=1.5, bridge=0.0, tip=1.05)


@lru_cache
def serene():
    """Calm: a long even oval, high quiet cheeks, a fine straight nose."""
    jaw = (1.2, 2.3, 3.0, 4.0, 4.9, 6.1, 7.8, 9.3, 10.6, 12.1, 13.1)
    front = [(0, 11.0), (0.4, 12.3), (1.0, 13.0), (2.0, 13.4), (3.6, 13.7), (6, 14.2), (9, 14.5), (12, 14.4), (15, 13.6)]
    nose = [(9.4, 0), (10.6, 0.40), (11.6, 1.20), (12.4, 2.10), (13.1, 2.55), (13.9, 2.35), (15.2, 1.75), (17.0, 1.10), (19.2, 0.50), (21.8, 0)]
    return head(jaw, front, 13.7, mouth=7.2, nose=12.9, round=1.84, rise=0.9, nosed=nose)


@lru_cache
def sharp():
    """Keen: high cheekbones, from there a straight line to a narrow pointed chin, a longer nose with a clear bridge."""
    jaw = (1.0, 1.9, 2.6, 3.5, 4.3, 5.4, 6.9, 8.3, 9.5, 11.2, 12.9)
    front = [(0, 11.4), (0.4, 12.7), (1.0, 13.3), (2.0, 13.6), (3.6, 13.6), (6, 14.0), (9, 14.4), (12, 14.4), (15, 13.7)]
    return head(jaw, front, 13.9, mouth=7.4, nose=13.3, round=1.86, rise=1.0, bridge=1.0, tip=1.40)


@lru_cache
def hearty():
    """Strong: a square, open face, a jaw with a corner and a broad soft chin; she has carried more than a pen."""
    jaw = (1.4, 2.6, 3.4, 4.5, 5.6, 7.1, 9.1, 10.7, 11.8, 12.7, 13.2)
    front = [(0, 10.6), (0.4, 12.0), (1.0, 12.8), (2.0, 13.2), (3.6, 13.4), (6, 14.0), (9, 14.5), (12, 14.4), (15, 13.6)]
    nose = [(9.8, 0), (11.0, 0.45), (11.9, 1.35), (12.6, 2.30), (13.2, 2.60), (14.1, 2.25), (15.4, 1.65), (17.2, 1.05), (19.4, 0.45), (22, 0)]
    return head(jaw, front, 13.9, mouth=7.2, nose=13.0, round=1.90, rise=0.8, nosed=nose)


MEN = {"candid": candid, "severe": severe, "boyish": boyish, "broad": broad}
WOMEN = {"tender": tender, "serene": serene, "sharp": sharp, "hearty": hearty}
HEADS = {**MEN, **WOMEN}
NECKS = {"tender": 0.0, "serene": 0.0, "sharp": 0.0, "hearty": 0.30, "candid": 1.0, "severe": 0.9, "boyish": 0.35, "broad": 1.45}  # how much of a grown man's neck each has

hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.172, 0.172, 0.168, 0.156, 0.138, 0.118, 0.112, 0.07, 0.035, 0.026])
EAR = np.array([0.0780, CHIN + 0.0890, -0.0100])
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin


def bare(entry):
    """Leaves out the skin that no collar shows, and what lies deep under the hair."""
    p, *_, faces, _ = entry.mesh
    a = np.degrees(np.abs(np.arctan2(p[:, 0], p[:, 2])))
    hidden = (p[:, 1] - CHIN > hairline(a) + 0.020) | (p[:, 1] < 1.385)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


def builder(name):
    """What `pack.write` does with the points of a hero with this head."""
    return fitted(HEADS[name], NECKS[name])


def fitted(one, thick):
    """Moves the shared head onto the head `one`, with `thick` as much of a grown man's neck."""

    def build(p, worn=False):
        p = np.asarray(p, float) * 1.0
        if worn:
            return p
        q = one().bend(p)
        y = q[..., 1]
        # The skin of the breast ends in a ring round the neck: it runs up to it instead of stopping short like a collar.
        x, z = q[..., 0], q[..., 2] + 0.022
        r = np.hypot(x, z)
        close = 1 - smooth(1.388, 1.430, y) * smooth(1.440, 1.434, y) * np.maximum(1 - 0.0415 / np.maximum(r, 0.0415), 0)
        q[..., 0], q[..., 2] = x * close, z * close - 0.022
        k = smooth(1.350, 1.440, y) * smooth(1.470, 1.445, y) * thick
        q[..., 0] *= 1 + 0.17 * k
        q[..., 2] = -0.018 + (q[..., 2] + 0.018) * (1 + 0.12 * k)
        return q

    return build


@lru_cache
def widest():
    """What hair lies on: the skull, with the fullest cheeks any of them has."""
    jaw = (3.0, 4.2, 5.0, 6.2, 7.4, 9.0, 11.0, 12.2, 12.9, 13.3, 13.6)
    return head(jaw, [(0, 10.6), (0.4, 12.0), (1.0, 12.7), (2.0, 13.2), (3.6, 13.6), (6, 14.2), (9, 14.7), (12, 14.5), (15, 13.8)], 14.4)


def jaw(name):
    """What paints the underside of this head's chin, for `head_part`."""
    return planes.under_chin(HEADS[name], 0.0010, ends=(46, 14), runs_out=42)
