"""Drawn shade: flat, with an edge, and lines that taper, as an animator would paint them."""

import math
from pathlib import Path

import numpy as np

from mesh import curve, smooth, spline, unit

WARM, COOL, GREY = (0.74, 0.66, 0.64), (0.76, 0.74, 0.86), (0.8, 0.8, 0.8)


def tone(p, shapes, tint=WARM):
    """Flat shade inside closed shapes, as an animator would paint it."""
    from PIL import Image, ImageDraw
    m = Image.new("L", (p.w * 2, p.h * 2))
    pen = ImageDraw.Draw(m)
    for q in shapes:
        pen.polygon([(u * p.w * 2, v * p.h * 2) for u, v in q], fill=255)
    m = np.asarray(m.resize((p.w, p.h), Image.LANCZOS), np.float32)[..., None] / 255
    rgb = np.asarray(p.rgb, np.float32) * (1 - m + m * np.array(tint, np.float32))
    p.rgb = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    p._draw()
    return p


def taper(p, points, width, ends=(0.1, 0.1)):
    """The outline of a pen stroke, `width` pixels at its thickest."""
    q = spline(np.array(points) * [p.w, p.h], 24)
    d = unit(np.gradient(q, axis=0))
    s = np.linspace(0, 1, 24)
    w = np.interp(s, [0, 0.35, 0.7, 1], [ends[0], 1, 0.8, ends[1]])[:, None] * width / 2
    n = np.stack([-d[:, 1], d[:, 0]], 1)
    return [tuple(x) for x in np.vstack([q + n * w, (q - n * w)[::-1]]) / [p.w, p.h]]


def pen(p, lines, width=5, tint=(0.42, 0.34, 0.36)):
    return tone(p, [taper(p, q, width) for q in lines], tint)


def wedge(u0, v0, u1, v1, w, bend=0.0):
    """A fold: a point that opens downwards, with a curved side."""
    t = np.linspace(0, 1, 12)
    mid = u0 + (u1 - u0) * t + bend * np.sin(t * math.pi)
    wide = w * t**1.3
    v = v0 + (v1 - v0) * t
    return [*zip(mid - wide * 0.35, v), *zip((mid + wide * 0.65)[::-1], v[::-1])]


def under(v, wave=0.0, k=3, u0=0, u1=1):
    """The shadow of something above, down to `v`."""
    u = np.linspace(u0, u1, 40)
    return [(u0, 0), *zip(u, v + wave * np.sin(u * math.tau * k)), (u1, 0)]


def hung(name, shape):
    """A garment as it fell in Blender (drape.py), `shape` points of it. It fell as a coarse net; this is the smooth cloth through its knots."""
    net = np.load(Path(__file__).resolve().parent / "draped" / f"{name}.npz")["q"].astype(float)
    rows, cols = shape
    wide = np.stack([curve(np.linspace(0, 1, net.shape[1]), row)(np.linspace(0, 1, cols)) for row in net])
    return np.stack([curve(np.linspace(0, 1, len(net)), wide[:, c])(np.linspace(0, 1, rows)) for c in range(cols)], 1)


def blur(x, k, axis):
    """Evens out along one axis; `k` grid steps wide."""
    n = int(k * 3) + 1
    w = np.exp(-0.5 * (np.arange(-n, n + 1) / k) ** 2)
    pad = [(0, 0)] * x.ndim
    pad[axis] = (n, n)
    y = np.pad(x, pad, mode="reflect", reflect_type="odd")
    return np.apply_along_axis(lambda c: np.convolve(c, w / w.sum(), "valid"), axis, y)


def folds(p, q, tint=WARM, line=(0.42, 0.34, 0.36), wide=5.0, depth=0.005, ink_at=0.006, pen_width=6, least=5, top=0.0):
    """Draws a fallen cloth's folds where they are: flat shade in the valleys, and a stroke down each deep one."""
    from PIL import Image
    n = unit(np.cross(np.gradient(q, axis=1), np.gradient(q, axis=0)))
    if np.sum(n * (q - q.mean((0, 1)) * [1, 0, 1]) * [1, 0, 1]) < 0:
        n = -n
    soft = blur(blur(q, 0.8, 1), 0.8, 0)
    deep = blur(np.einsum("ijk,ijk->ij", blur(soft, wide, 1) - soft, n), 1.6, 0)
    deep = deep * smooth(top - 0.15, top + 0.15, np.linspace(0, 1, len(deep)))[:, None]  # small dents higher up look like stains
    d = np.asarray(Image.fromarray(deep.astype(np.float32)).resize((p.w, p.h), Image.BICUBIC))
    m = np.clip((d - depth) / np.maximum(np.hypot(*np.gradient(d)), 1e-7) / 1.5 + 0.5, 0, 1)[..., None]
    rgb = np.asarray(p.rgb, np.float32) * (1 - m + m * np.array(tint, np.float32))
    p.rgb = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    p._draw()
    # The strokes follow the valleys' floors from row to row.
    rows, cols = deep.shape
    going, done = [], []
    for r in range(rows):
        x = deep[r]
        floor = [c for c in range(1, cols - 1) if x[c] > ink_at and x[c] >= x[c - 1] and x[c] > x[c + 1]]
        still = []
        for g in going:
            c = min(floor, key=lambda c: abs(c - g[-1][1]), default=None)
            if c is not None and abs(c - g[-1][1]) <= 2.5:
                g.append((r, c))
                floor.remove(c)
                still.append(g)
            else:
                done.append(g)
        going = still + [[(r, c)] for c in floor]
    strokes = [g for g in done + going if len(g) >= least]
    pen(p, [[((c + 0.5) / cols, (r + 0.5) / rows) for r, c in [g[int(k)] for k in np.linspace(0, len(g) - 1, 5)]] for g in strokes], pen_width, line)
    return p
