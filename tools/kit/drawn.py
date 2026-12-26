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


def raised(p, lines, high, width, soft=2.0):
    """Strokes that stand out of the surface (or are cut into it, below 0) by `high` millimetres, `width` pixels wide."""
    from PIL import Image, ImageDraw, ImageFilter

    m = Image.new("L", (p.w, p.h))
    to = ImageDraw.Draw(m)
    for q in lines:
        to.polygon([(u * p.w, v * p.h) for u, v in taper(p, q, width, (0.35, 0.35))], fill=255)
    m = np.asarray(m.filter(ImageFilter.GaussianBlur(soft)), np.float32) / 255
    return p.emboss(lambda u, v: high * m)


def lumps(p, places, high):
    """Warts and knots: (u, v, radius in pixels), each a flat bump with a shadow under it."""
    for u, v, r in places:
        a = np.linspace(0, math.tau, 15)[:-1]
        k = 1 + 0.12 * np.sin(a * 3 + u * 40)
        x, y = u + r * k * np.cos(a) / p.w, v + r * k * np.sin(a) / p.h
        tone(p, [list(zip(x + 0.25 * r / p.w, y + 0.45 * r / p.h))], (0.62, 0.56, 0.56))
        tone(p, [list(zip(x, y))], (1.10, 1.08, 1.04))
        p.emboss(lambda uu, vv, u=u, v=v, r=r: high * np.clip(1.25 - ((uu - u) * p.w / r) ** 2 - ((vv - v) * p.h / r) ** 2, 0, 1))
    return p


def stitches(p, line, n, long, tint, width=5, lean=0.25):
    """`n` stitches of thread across a line, uneven as by a hand that sews badly; `long` in pixels."""
    q = spline(np.asarray(line, float) * [p.w, p.h], n * 4)
    d = unit(np.gradient(q, axis=0))
    rng = np.random.default_rng(n)
    out = []
    for k in range(2, n * 4, 4):
        across = np.array([-d[k, 1], d[k, 0]]) + d[k] * lean * rng.uniform(-1, 1.6)
        e = across * long * rng.uniform(0.38, 0.62)
        out.append([(q[k] - e) / [p.w, p.h], (q[k] + e * 0.1) / [p.w, p.h], (q[k] + e) / [p.w, p.h]])
    pen(p, [[x + np.array([1.5, 2.5]) / [p.w, p.h] for x in s] for s in out], width + 2, (0.45, 0.40, 0.42))
    for s in out:
        p.poly(taper(p, s, width, (0.7, 0.7)), tint)
    return raised(p, out, 1.6, width + 1, 1.2)


def sewn(p, corners, colour, thread, long=16, n=6):
    """A patch of other cloth sewn on: a thick edge, a shadow under it, stitches all round."""
    c = np.asarray(corners, float)
    ring = np.vstack([np.linspace(c[k], c[(k + 1) % len(c)], 12)[:-1] for k in range(len(c))])
    mid = ring.mean(0)
    wave = 1 + 0.02 * np.sin(np.arange(len(ring)) * 1.7)[:, None] + 0.015 * np.sin(np.arange(len(ring)) * 0.6 + 1)[:, None]
    ring = mid + (ring - mid) * wave
    tone(p, [[tuple(x) for x in ring + np.array([5, 9]) / [p.w, p.h]]], (0.58, 0.52, 0.54))
    p.poly([tuple(x) for x in ring], colour)
    low = [tuple(x) for x in ring] + [tuple(x) for x in (mid + (ring - mid) * 0.93)[::-1]]
    tone(p, [low], (0.80, 0.76, 0.78))
    from PIL import Image, ImageDraw, ImageFilter

    m = Image.new("L", (p.w, p.h))
    ImageDraw.Draw(m).polygon([(u * p.w, v * p.h) for u, v in ring], fill=255)
    m = np.asarray(m.filter(ImageFilter.GaussianBlur(2.5)), np.float32) / 255
    p.emboss(lambda u, v: 2.2 * m)
    for k in range(len(c)):
        a, b = c[k], c[(k + 1) % len(c)]
        far = np.hypot(*((b - a) * [p.w, p.h]))
        stitches(p, [a + (b - a) * 0.06, (a + b) / 2, b - (b - a) * 0.06], max(3, round(n * far / 130)), long, thread, 5)
    return p


def seam(p, line, thread, gap=11, step=30, width=6):
    """Where two pieces of cloth meet: a groove, and a row of stitches beside it that holds the edge down."""
    q = spline(np.asarray(line, float) * [p.w, p.h], 60)
    d = unit(np.gradient(q, axis=0))
    side = np.stack([-d[:, 1], d[:, 0]], 1) * gap
    size = np.array([p.w, p.h])
    pen(p, [q[::6] / size], width, (0.52, 0.46, 0.48))
    raised(p, [q[::6] / size], -2.0, width + 1, 1.5)
    raised(p, [(q + side * 0.55)[::6] / size], 1.3, gap, 2.5)
    far = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
    for k in np.arange(step * 0.5, far[-1] - step * 0.5, step):
        a, b = (np.array([np.interp(x, far, (q + side)[:, i]) for i in (0, 1)]) for x in (k - step * 0.24, k + step * 0.24))
        p.poly(taper(p, [a / size, (a + b) / 2 / size, b / size], width * 0.8, (0.6, 0.6)), thread)
    return p


def muddy(p, v, seed=0, tint=(0.74, 0.76, 0.80)):
    """Dirt from the floor, up to an uneven line at `v` or so."""
    u, vv = p.grid()
    x = u * math.tau
    line = v + 0.030 * np.sin(x * 4 + seed) + 0.020 * np.sin(x * 9 + seed * 2.3) + 0.010 * np.sin(x * 23 + seed)
    m = np.clip((vv - line) * p.h / 2, 0, 1)[..., None]
    from PIL import Image

    rgb = np.asarray(p.rgb, np.float32) * (1 - m + m * np.array(tint, np.float32))
    p.rgb = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    p._draw()
    return p


def quad(u, v, wide, high, turn=0.0):
    """The corners of a patch round (u, v), none of its sides straight to the others."""
    c = np.array([(-1, -0.9), (0.94, -1), (1, 0.92), (-0.92, 1)]) * [wide / 2, high / 2]
    k, s = math.cos(turn), math.sin(turn)
    return [(u + x * k - y * s, v + x * s + y * k) for x, y in c]
